import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  AgentRunRepositoryService,
  AgentSessionRepositoryService,
  RunPermissionBoundaryRepositoryService,
  WaggleRuntimeToolExecutor,
  createInMemoryWaggleRepositories
} from "../packages/core/dist/index.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const manifest = readJson("../examples/sample-agent-package/agent.package.json");
const productIntegrationManifest = readJson("../config/product-integration.sample.json");
const toolRegistry = readJson("../config/tool-registry.sample.json");

async function createToolExecutorFixture({ packageManifest = manifest, productToolProvider, now = () => "2026-05-31T00:00:00.000Z" } = {}) {
  const repositories = createInMemoryWaggleRepositories();
  await repositories.agentPackages.upsert(packageManifest);
  for (const tool of toolRegistry.tools) {
    await repositories.toolDefinitions.upsert(tool);
  }
  await repositories.productIntegrations.upsert({
    kind: "ProductIntegrationRegistryRecord",
    productId: productIntegrationManifest.productId,
    manifest: productIntegrationManifest,
    status: "verified",
    registryVersion: 1,
    verification: { status: "verified", checkedAt: now(), checks: [], errors: [] },
    versions: [],
    createdAt: now(),
    updatedAt: now(),
    createdBy: "system",
    updatedBy: "system"
  });
  const sessions = new AgentSessionRepositoryService(repositories, now);
  const runs = new AgentRunRepositoryService(repositories, now);
  const boundaries = new RunPermissionBoundaryRepositoryService(repositories);
  const executor = new WaggleRuntimeToolExecutor(repositories, productToolProvider, now);
  await sessions.create({
    id: "session_tool_executor_1",
    productId: productIntegrationManifest.productId,
    productSessionId: "product_session_tool_executor_1",
    workspaceId: "workspace_tool_executor_1",
    actorUserId: "user_tool_executor_1",
    packageRef: { id: packageManifest.packageId, version: packageManifest.version }
  });
  const run = await runs.create({ id: "run_tool_executor_1", sessionId: "session_tool_executor_1" });
  const runPermissionBoundary = await boundaries.getForRun(run.id);
  assert.ok(runPermissionBoundary);
  return { repositories, executor, run, runPermissionBoundary };
}

function createRuntimeToolCallInput({ run, runPermissionBoundary, toolName, toolCallId, input }) {
  return {
    runId: run.id,
    sessionId: run.sessionId,
    packageId: run.packageRef.id,
    workspaceId: run.workspaceId,
    actorUserId: run.actorUserId,
    toolName,
    toolVersion: "0.1.0",
    toolCallId,
    input,
    runPermissionBoundary
  };
}

test("RuntimeToolExecutor executes allowed tool through Tool Proxy evidence path", async () => {
  const productToolProvider = {
    call: async () => ({ output: { matches: [], secretToken: "token=provider-secret" } })
  };
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_allowed_1",
    input: { query: "hello", secretToken: "token=hidden-value" }
  }));

  assert.equal(result.status, "ok");
  assert.deepEqual(result.output.matches, []);
  assert.equal(result.output.secretToken, "[redacted]");
  assert.equal((await repositories.toolCalls.get("tool_call_allowed_1")).status, "executed");
  assert.equal((await repositories.toolCalls.get("tool_call_allowed_1")).input.secretToken, "[redacted]");
  assert.equal((await repositories.toolCalls.get("tool_call_allowed_1")).output.secretToken, "[redacted]");
  assert.equal((await repositories.permissionDecisions.get("permission_decision_tool_call_allowed_1")).decision, "allow");
  assert.ok((await repositories.traceEvents.list()).some((event) => event.runId === run.id && event.type === "tool.call.completed"));
  assert.ok((await repositories.auditRecords.list()).some((record) => record.action === "tool_call.executed"));
});

test("RuntimeToolExecutor denies protected or schema-invalid tool calls fail closed", async () => {
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture();

  const denied = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "shell.exec",
    toolCallId: "tool_call_denied_1",
    input: { command: "echo no" }
  }));

  assert.equal(denied.status, "deny");
  assert.equal(denied.reason, "protected_tool_family");
  assert.equal((await repositories.toolCalls.get("tool_call_denied_1")).status, "denied");
  assert.equal((await repositories.permissionDecisions.get("permission_decision_tool_call_denied_1")).decision, "deny");

  const invalid = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_invalid_schema_1",
    input: { limit: 1 }
  }));

  assert.equal(invalid.status, "deny");
  assert.equal(invalid.reason, "tool_input_schema_invalid");
  assert.deepEqual((await repositories.permissionDecisions.get("permission_decision_tool_call_invalid_schema_1")).details.schemaErrors, ["input.query is required"]);
});

test("RuntimeToolExecutor returns ask without provider execution when boundary requires confirmation", async () => {
  const askManifest = {
    ...manifest,
    tools: manifest.tools.map((tool) => tool.name === "sample.propose" ? { ...tool, decision: "ask" } : tool)
  };
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ packageManifest: askManifest });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.propose",
    toolCallId: "tool_call_ask_1",
    input: { summary: "needs confirmation", idempotencyKey: "idem_ask_1" }
  }));

  assert.equal(result.status, "ask");
  assert.equal(result.terminateTurn, true);
  assert.equal((await repositories.toolCalls.get("tool_call_ask_1")).status, "allowed");
  assert.equal((await repositories.permissionDecisions.get("permission_decision_tool_call_ask_1")).decision, "ask");
  const traceEvents = await repositories.traceEvents.list();
  const artifactEvent = traceEvents.find((event) => event.type === "artifact.created");
  assert.ok(artifactEvent);
  assert.equal(artifactEvent.payload.businessEffectProposal.kind, "business_effect_proposal");
  assert.ok(traceEvents.some((event) => event.type === "run.waiting_for_confirmation" && event.payload.proposalId === artifactEvent.payload.businessEffectProposal.id));
});

test("RuntimeToolExecutor enforces tool-call idempotency for proposal tools", async () => {
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture();

  const first = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.propose",
    toolCallId: "tool_call_idem_1",
    input: { summary: "same proposal", idempotencyKey: "idem_tool_1" }
  }));
  const replay = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.propose",
    toolCallId: "tool_call_idem_2",
    input: { summary: "same proposal", idempotencyKey: "idem_tool_1" }
  }));
  const conflict = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.propose",
    toolCallId: "tool_call_idem_3",
    input: { summary: "changed proposal", idempotencyKey: "idem_tool_1" }
  }));

  assert.equal(first.status, "ok");
  assert.equal(replay.status, "ok");
  assert.equal(replay.output.proposalId, first.output.proposalId);
  assert.equal(conflict.status, "deny");
  assert.equal(conflict.reason, "tool_idempotency_conflict");
  assert.equal((await repositories.toolCalls.get("tool_call_idem_2")).status, "executed");
  assert.equal((await repositories.permissionDecisions.get("permission_decision_tool_call_idem_2")).reason, "tool_idempotency_replay");
  assert.equal((await repositories.idempotencyKeys.get("tool_call:run_tool_executor_1:idem_tool_1")).resultRef, "tool_call_idem_1");
});
