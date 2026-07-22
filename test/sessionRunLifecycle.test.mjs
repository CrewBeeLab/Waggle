import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AgentRunRepositoryService, AgentSessionRepositoryService, CallbackDeliveryService, LocalRunExecutionService, RunEvidenceRepositoryService, WaggleRuntimeToolExecutor, createInMemoryWaggleRepositories } from "../packages/core/dist/index.js";
import { defaultProjectPolicy } from "../packages/protocol/dist/index.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const manifest = readJson("../examples/sample-agent-package/agent.package.json");
const productIntegrationManifest = readJson("../config/product-integration.sample.json");
const toolRegistry = readJson("../config/tool-registry.sample.json");

async function createLifecycleServices(now = () => "2026-05-30T00:00:00.000Z") {
  const repositories = createInMemoryWaggleRepositories();
  await repositories.agentPackages.upsert(manifest);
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
  return {
    repositories,
    sessions: new AgentSessionRepositoryService(repositories, now),
    runs: new AgentRunRepositoryService(repositories, now),
    runEvidence: new RunEvidenceRepositoryService(repositories)
  };
}

async function createRuntimeTestRun(services, suffix, message = suffix) {
  const sessionId = `session_${suffix}`;
  const runId = `run_${suffix}`;
  await services.sessions.create({
    id: sessionId,
    productId: "sample-product",
    productSessionId: `product_${sessionId}`,
    workspaceId: `workspace_${suffix}`,
    actorUserId: `user_${suffix}`,
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  await services.runs.create({ id: runId, sessionId, input: { type: "message", message } });
  return { sessionId, runId };
}

async function seedProjectWithCapabilities(repositories, projectId, now = () => "2026-05-30T00:00:00.000Z", policy = defaultProjectPolicy) {
  const timestamp = now();
  await repositories.projects.upsert({
    id: projectId,
    displayName: projectId,
    status: "active",
    policy,
    createdAt: timestamp,
    updatedAt: timestamp
  });
  await repositories.projectCapabilityBindings.upsert({
    id: `pcb_${projectId}_runtime`,
    projectId,
    providerId: "waggle.runtime",
    capabilities: ["tool_proxy", "model_gateway", "event_sink"],
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp
  });
}

test("AgentRun lifecycle persists scheduling-ready state, queue, idempotency, and monotonic trace", async () => {
  const { repositories, sessions, runs, runEvidence } = await createLifecycleServices();
  await sessions.create({
    id: "session_lifecycle_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_lifecycle_unit_1",
    workspaceId: "workspace_lifecycle_unit_1",
    actorUserId: "user_lifecycle_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });

  const run = await runs.create({
    id: "run_lifecycle_unit_1",
    sessionId: "session_lifecycle_unit_1",
    inputRef: "input_lifecycle_unit_1",
    input: { type: "message", message: "unit lifecycle" },
    contextPatch: { currentRoute: "/unit" },
    requestedAgentPackageId: "sample.assistant",
    requestedAgentId: "default",
    idempotencyKey: "idem_lifecycle_unit_1"
  });

  assert.equal(run.status, "worker_scheduled");
  assert.equal(run.requestedAgentPackageId, "sample.assistant");
  assert.equal(run.requestedAgentId, "default");
  assert.equal(run.resolvedAgentPackageSource, "request");
  assert.equal(run.resolvedAgentId, "default");
  assert.equal(run.resolvedAgentSource, "request");
  assert.equal(run.metadata.contextPacked, true);
  const boundary = await repositories.runPermissionBoundaries.get(run.runPermissionBoundaryId);
  assert.deepEqual(boundary.allowedTools, manifest.toolManifest.allowedTools);
  assert.ok(boundary.deniedTools.includes("shell.*"));
  assert.ok(boundary.deniedTools.includes("model_provider.*"));
  assert.equal(boundary.expiresAt, "2026-05-30T00:15:00.000Z");
  assert.equal((await repositories.runQueue.get("run_queue_run_lifecycle_unit_1")).status, "queued");
  assert.equal((await repositories.idempotencyKeys.get("create_run:session_lifecycle_unit_1:idem_lifecycle_unit_1")).resultRef, "run_lifecycle_unit_1");
  const acceptedMessages = await sessions.messages("session_lifecycle_unit_1");
  assert.equal(acceptedMessages.length, 1);
  assert.equal(acceptedMessages[0].content, "unit lifecycle");
  assert.equal(acceptedMessages[0].metadata.runId, run.id);
  assert.equal(acceptedMessages[0].metadata.status, "accepted");
  assert.deepEqual((await repositories.traceEvents.list()).filter((event) => event.runId === run.id).map((event) => event.sequence), [1, 2, 3, 4, 5, 6, 7]);
  const secretMarker = "WAGGLE_SECRET_MARKER_LIFECYCLE_1";
  await repositories.traceEvents.create({ id: "trace_run_lifecycle_unit_1_pi_message_start", runId: run.id, sequence: 8, timestamp: "2026-05-30T00:00:08.000Z", type: "pi.message_start", actor: "model", payload: { type: "message_start", message: { role: "assistant", content: [] } }, redactionLevel: "partial" });
  await repositories.traceEvents.create({ id: "trace_run_lifecycle_unit_1_pi_message", runId: run.id, sequence: 9, timestamp: "2026-05-30T00:00:09.000Z", type: "pi.message_update", actor: "model", payload: { type: "message_update", message: { role: "assistant", content: [{ type: "text", text: `streaming ${secretMarker}` }] }, assistantMessageEvent: { type: "text_delta", delta: "streaming", contentIndex: 0, partial: { role: "assistant", content: [{ type: "text", text: `streaming ${secretMarker}` }] } } }, redactionLevel: "partial" });
  await repositories.traceEvents.create({ id: "trace_run_lifecycle_unit_1_pi_tool_delta", runId: run.id, sequence: 10, timestamp: "2026-05-30T00:00:10.000Z", type: "pi.message_update", actor: "model", payload: { type: "message_update", message: { role: "assistant", content: [{ type: "toolCall", name: "workspace.patch", arguments: { patchText: secretMarker } }] }, assistantMessageEvent: { type: "toolcall_delta", delta: secretMarker, contentIndex: 1, partial: { arguments: { patchText: secretMarker } } } }, redactionLevel: "partial" });
  await repositories.traceEvents.create({ id: "trace_run_lifecycle_unit_1_pi_tool_start", runId: run.id, sequence: 11, timestamp: "2026-05-30T00:00:11.000Z", type: "pi.tool_execution_start", actor: "tool", payload: { toolCallId: "tool_lifecycle_1", toolName: "shell.exec" }, redactionLevel: "partial" });
  await repositories.traceEvents.create({ id: "trace_run_lifecycle_unit_1_tool_start", runId: run.id, sequence: 12, timestamp: "2026-05-30T00:00:12.000Z", type: "tool.call.started", actor: "tool", payload: { toolCallId: "tool_lifecycle_1", toolName: "shell.exec", input: { command: `echo ${secretMarker}`, env: { TOKEN: secretMarker }, apiKey: "secret-key" } }, redactionLevel: "partial" });
  await repositories.traceEvents.create({ id: "trace_run_lifecycle_unit_1_tool_complete", runId: run.id, sequence: 13, timestamp: "2026-05-30T00:00:13.000Z", type: "tool.call.completed", actor: "tool", payload: { toolCallId: "tool_lifecycle_1", toolName: "shell.exec", output: { ok: true, stdout: secretMarker, stderr: "", exitCode: 0, timedOut: false, truncated: false } }, redactionLevel: "partial" });
  await repositories.traceEvents.create({ id: "trace_run_lifecycle_unit_1_pi_tool_end", runId: run.id, sequence: 14, timestamp: "2026-05-30T00:00:14.000Z", type: "pi.tool_execution_end", actor: "tool", payload: { toolCallId: "tool_lifecycle_1", toolName: "shell.exec" }, redactionLevel: "partial" });
  const productEvents = await runEvidence.listProductRunEvents(run.id);
  const messageDelta = productEvents.find((event) => event.type === "message.delta");
  assert.deepEqual(messageDelta.payload, { messageId: `message_${run.id}_8`, messagePartId: `message_${run.id}_8_text_0`, kind: "text", delta: "streaming", renderHint: "markdown" });
  assert.equal(productEvents.some((event) => event.sequence === 10), false);
  assert.equal(JSON.stringify(productEvents).includes(secretMarker), false);
  assert.equal(JSON.stringify(productEvents).includes('"arguments"'), false);
  assert.equal(JSON.stringify(productEvents).includes('"patchText"'), false);
  const toolEvent = productEvents.find((event) => event.type === "tool.call.started" && event.payload.toolCallId === "tool_lifecycle_1");
  assert.ok(toolEvent);
  assert.equal("input" in toolEvent.payload, false);
  assert.equal("apiKey" in toolEvent.payload, false);
  assert.equal(JSON.stringify(toolEvent.payload.publicView).includes("secret-key"), false);
  const toolEvents = productEvents.filter((event) => event.payload.toolCallId === "tool_lifecycle_1");
  assert.equal(toolEvents.filter((event) => event.type === "tool.call.started").length, 1);
  assert.equal(toolEvents.filter((event) => event.type === "tool.call.completed").length, 1);
  const completedToolEvent = toolEvents.find((event) => event.type === "tool.call.completed");
  assert.equal("toolName" in completedToolEvent.payload, false);
  assert.equal("toolName" in completedToolEvent.payload.publicView, false);
  assert.equal("inputPreview" in completedToolEvent.payload.publicView, false);
  assert.equal("outputPreview" in completedToolEvent.payload.publicView, false);

  await repositories.workspaceFileOperations.upsert({
    id: "wfo_lifecycle_stable_1",
    projectId: "project_lifecycle_unit_1",
    workspaceId: run.workspaceId,
    runId: run.id,
    toolCallId: "tool_lifecycle_workspace_1",
    operation: "patch",
    path: "src/live.ts",
    decision: "ask",
    reason: "workspace_patch_staged_for_review",
    diffRef: "diff_tool_lifecycle_workspace_1",
    createdAt: "2026-05-29T00:00:00.000Z"
  });
  const firstWorkspaceEvents = await runEvidence.listProductRunEvents(run.id);
  const stableWorkspaceEvent = firstWorkspaceEvents.find((event) => event.eventId === "workspace_operation_wfo_lifecycle_stable_1");
  assert.ok(stableWorkspaceEvent);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const replay = await runEvidence.listProductRunEvents(run.id);
    assert.deepEqual(replay.find((event) => event.eventId === stableWorkspaceEvent.eventId), stableWorkspaceEvent);
  }
  const maxSequence = firstWorkspaceEvents.reduce((max, event) => Math.max(max, event.sequence), 0);
  await repositories.workspaceFileOperations.upsert({
    id: "wfo_lifecycle_stable_2",
    projectId: "project_lifecycle_unit_1",
    workspaceId: run.workspaceId,
    runId: run.id,
    toolCallId: "tool_lifecycle_workspace_2",
    operation: "read",
    path: "src/older.ts",
    decision: "allow",
    reason: "workspace_path_allowed",
    createdAt: "2026-05-28T00:00:00.000Z"
  });
  const appendedWorkspaceEvents = await runEvidence.listProductRunEvents(run.id);
  const appendedWorkspaceEvent = appendedWorkspaceEvents.find((event) => event.eventId === "workspace_operation_wfo_lifecycle_stable_2");
  assert.ok(appendedWorkspaceEvent.sequence > maxSequence);
  assert.deepEqual(appendedWorkspaceEvents.find((event) => event.eventId === stableWorkspaceEvent.eventId), stableWorkspaceEvent);

  const duplicate = await runs.create({
    id: "run_lifecycle_unit_duplicate_not_used",
    sessionId: "session_lifecycle_unit_1",
    inputRef: "input_lifecycle_unit_1",
    input: { type: "message", message: "unit lifecycle" },
    contextPatch: { currentRoute: "/unit" },
    requestedAgentPackageId: "sample.assistant",
    requestedAgentId: "default",
    idempotencyKey: "idem_lifecycle_unit_1"
  });
  assert.equal(duplicate.id, "run_lifecycle_unit_1");
  assert.equal((await repositories.agentRuns.list()).length, 1);

  await assert.rejects(
    () => runs.create({ sessionId: "session_lifecycle_unit_1", inputRef: "different", idempotencyKey: "idem_lifecycle_unit_1" }),
    { name: "IdempotencyConflictError" }
  );
});

test("RunPermissionBoundary expiry aligns with the Project Run deadline", async () => {
  const now = () => "2026-05-30T00:00:00.000Z";
  const services = await createLifecycleServices(now);
  await seedProjectWithCapabilities(services.repositories, "project_long_run_boundary", now, { ...defaultProjectPolicy, maxRunDurationSeconds: 2700 });
  await services.sessions.create({
    id: "session_long_run_boundary",
    projectId: "project_long_run_boundary",
    productId: "sample-product",
    productSessionId: "product_session_long_run_boundary",
    workspaceId: "workspace_long_run_boundary",
    actorUserId: "user_long_run_boundary",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });

  const run = await services.runs.create({ id: "run_long_run_boundary", sessionId: "session_long_run_boundary", input: { type: "message", message: "long governed run" } });
  const boundary = await services.repositories.runPermissionBoundaries.get(run.runPermissionBoundaryId);
  assert.equal(boundary.expiresAt, "2026-05-30T00:45:00.000Z");
});

test("Direct Mode shell projections retain bounded command and output previews without secrets", async () => {
  const { repositories, sessions, runs, runEvidence } = await createLifecycleServices();
  const projectId = "project_direct_shell_projection_1";
  await repositories.projects.upsert({
    id: projectId,
    displayName: "Direct shell projection",
    status: "active",
    policy: defaultProjectPolicy,
    metadata: { createdFromTemplate: "desktop-default", labels: ["desktop"] },
    createdAt: "2026-05-30T00:00:00.000Z",
    updatedAt: "2026-05-30T00:00:00.000Z"
  });
  await sessions.create({ id: "session_direct_shell_projection_1", productId: "sample-product", productSessionId: "product_direct_shell_projection_1", workspaceId: "workspace_direct_shell_projection_1", actorUserId: "user_direct_shell_projection_1", packageRef: { id: "sample.assistant", version: "0.7.0" } });
  const createdRun = await runs.create({ id: "run_direct_shell_projection_1", sessionId: "session_direct_shell_projection_1", inputRef: "input_direct_shell_projection_1", input: { type: "message", message: "run shell" }, idempotencyKey: "idem_direct_shell_projection_1" });
  const run = { ...createdRun, projectId };
  await repositories.agentRuns.upsert(run);
  const toolCallId = "tool_direct_shell_projection_1";
  const secret = "WAGGLE_SECRET_MARKER_DIRECT_1";
  const command = `echo DIRECT_SAFE_MARKER token=${secret}`;
  const input = { command, cwd: ".", env: { TOKEN: secret } };
  const output = { ok: true, stdout: `DIRECT_SAFE_MARKER\n${secret}\n`, stderr: "", exitCode: 0, timedOut: false, truncated: false };
  await repositories.traceEvents.create({ id: "trace_direct_shell_start", runId: run.id, sequence: 8, timestamp: "2026-05-30T00:00:08.000Z", type: "tool.call.started", actor: "tool", payload: { toolCallId, toolName: "shell.exec", input }, redactionLevel: "partial" });
  await repositories.traceEvents.create({ id: "trace_direct_shell_complete", runId: run.id, sequence: 9, timestamp: "2026-05-30T00:00:09.250Z", type: "tool.call.completed", actor: "tool", payload: { toolCallId, toolName: "shell.exec", output }, redactionLevel: "partial" });
  await repositories.toolCalls.upsert({ id: toolCallId, runId: run.id, sessionId: run.sessionId, packageId: run.packageRef.id, toolName: "shell.exec", status: "executed", input, output, createdAt: "2026-05-30T00:00:08.000Z" });

  const events = await runEvidence.listProductRunEvents(run.id);
  const started = events.find((event) => event.type === "tool.call.started" && event.payload.toolCallId === toolCallId);
  const completed = events.find((event) => event.type === "tool.call.completed" && event.payload.toolCallId === toolCallId);
  assert.equal(started.payload.publicView.inputPreview.content, "echo DIRECT_SAFE_MARKER token=[redacted]");
  assert.equal(completed.payload.publicView.inputPreview.content, "echo DIRECT_SAFE_MARKER token=[redacted]");
  assert.equal(completed.payload.publicView.outputPreview.stdoutPreview, "DIRECT_SAFE_MARKER\n[redacted]\n");
  assert.equal(completed.payload.publicView.outputPreview.stderrPreview, "");
  assert.equal(completed.payload.publicView.outputPreview.exitCode, 0);
  assert.equal(completed.payload.publicView.durationMs, 1250);
  assert.equal(JSON.stringify(events).includes(secret), false);

  const [toolCall] = await runEvidence.listPublicToolCalls(run.id);
  assert.equal(toolCall.publicView.inputPreview.content, "echo DIRECT_SAFE_MARKER token=[redacted]");
  assert.equal(toolCall.publicView.outputPreview.stdoutPreview, "DIRECT_SAFE_MARKER\n[redacted]\n");
  assert.equal(toolCall.publicView.durationMs, 1250);
  assert.equal(toolCall.publicView.actions?.some((action) => action.type === "show_full_output") ?? false, false);
  assert.equal(JSON.stringify(toolCall).includes(secret), false);

  const failedToolCallId = "tool_direct_shell_projection_failed_1";
  const failedInput = { command: "node -e fail", cwd: "." };
  const failedOutput = { ok: false, stdout: "", stderr: "DIRECT_FAILURE\n", exitCode: 7, timedOut: false, truncated: false };
  await repositories.traceEvents.create({ id: "trace_direct_shell_failed_start", runId: run.id, sequence: 10, timestamp: "2026-05-30T00:00:10.000Z", type: "tool.call.started", actor: "tool", payload: { toolCallId: failedToolCallId, toolName: "shell.exec", input: failedInput }, redactionLevel: "partial" });
  await repositories.traceEvents.create({ id: "trace_direct_shell_failed_end", runId: run.id, sequence: 11, timestamp: "2026-05-30T00:00:10.125Z", type: "tool.call.failed", actor: "tool", payload: { toolCallId: failedToolCallId, toolName: "shell.exec", output: failedOutput }, redactionLevel: "partial" });
  await repositories.toolCalls.upsert({ id: failedToolCallId, runId: run.id, sessionId: run.sessionId, packageId: run.packageRef.id, toolName: "shell.exec", status: "failed", input: failedInput, output: failedOutput, createdAt: "2026-05-30T00:00:10.000Z" });
  const failedEvent = (await runEvidence.listProductRunEvents(run.id)).find((event) => event.type === "tool.call.failed" && event.payload.toolCallId === failedToolCallId);
  assert.equal(failedEvent.payload.publicView.status, "failed");
  assert.equal(failedEvent.payload.publicView.outputPreview.stderrPreview, "DIRECT_FAILURE\n");
  assert.equal(failedEvent.payload.publicView.outputPreview.exitCode, 7);
  assert.equal(failedEvent.payload.publicView.durationMs, 125);
});

test("public PI message projection stays bounded and strips cumulative and tool argument payloads", async () => {
  const { repositories, sessions, runs, runEvidence } = await createLifecycleServices();
  await sessions.create({ id: "session_public_message_projection_1", productId: "sample-product", productSessionId: "product_public_message_projection_1", workspaceId: "workspace_public_message_projection_1", actorUserId: "user_public_message_projection_1", packageRef: { id: "sample.assistant", version: "0.7.0" } });
  const run = await runs.create({ id: "run_public_message_projection_1", sessionId: "session_public_message_projection_1", inputRef: "input_public_message_projection_1", input: { type: "message", message: "stream tokens" }, idempotencyKey: "idem_public_message_projection_1" });
  const initialSequence = Math.max(...(await repositories.traceEvents.list()).filter((event) => event.runId === run.id).map((event) => event.sequence));
  await repositories.traceEvents.create({ id: "trace_public_message_projection_start", runId: run.id, sequence: initialSequence + 1, timestamp: "2026-05-30T00:01:00.000Z", type: "pi.message_start", actor: "model", payload: { type: "message_start", message: { role: "assistant", content: [] } }, redactionLevel: "partial" });
  let cumulative = "";
  let rawBytes = 0;
  for (let index = 0; index < 1000; index += 1) {
    cumulative += "token ";
    const payload = { type: "message_update", message: { role: "assistant", content: [{ type: "text", text: cumulative }] }, assistantMessageEvent: { type: "text_delta", delta: "token ", contentIndex: 0, partial: { role: "assistant", content: [{ type: "text", text: cumulative }] } } };
    rawBytes += Buffer.byteLength(JSON.stringify(payload));
    await repositories.traceEvents.create({ id: `trace_public_message_projection_delta_${index}`, runId: run.id, sequence: initialSequence + 2 + index, timestamp: "2026-05-30T00:01:01.000Z", type: "pi.message_update", actor: "model", payload, redactionLevel: "partial" });
  }
  const secretMarker = "WAGGLE_SECRET_MARKER_PROJECTION_1";
  await repositories.traceEvents.create({ id: "trace_public_message_projection_end", runId: run.id, sequence: initialSequence + 1002, timestamp: "2026-05-30T00:01:02.000Z", type: "pi.message_end", actor: "model", payload: { type: "message_end", message: { role: "assistant", content: [{ type: "text", text: cumulative }, { type: "toolCall", name: "workspace.patch", arguments: { patchText: secretMarker } }] } }, redactionLevel: "partial" });

  const events = await runEvidence.listProductRunEvents(run.id);
  const deltas = events.filter((event) => event.type === "message.delta");
  const completed = events.find((event) => event.type === "message.completed");
  const publicBytes = Buffer.byteLength(JSON.stringify(deltas));
  assert.equal(deltas.length, 1000);
  assert.equal(new Set(deltas.map((event) => event.payload.messagePartId)).size, 1);
  assert.ok(Math.max(...deltas.map((event) => Buffer.byteLength(JSON.stringify(event.payload)))) < 256);
  assert.ok(rawBytes > publicBytes * 5);
  assert.equal(completed.payload.finalText, cumulative);
  assert.equal(JSON.stringify(events).includes(secretMarker), false);
  assert.equal(JSON.stringify(events).includes('"message"'), false);
  assert.equal(JSON.stringify(events).includes('"partial":'), false);
  assert.equal(JSON.stringify(await runEvidence.listPublicTraceEvents(run.id)).includes(secretMarker), false);
});

test("RunPermissionBoundary allows package tools and denies prohibited runtime tool calls", async () => {
  const { repositories, sessions, runs } = await createLifecycleServices(() => "2026-05-30T00:00:00.000Z");
  await sessions.create({
    id: "session_boundary_enforcement_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_boundary_enforcement_unit_1",
    workspaceId: "workspace_boundary_enforcement_unit_1",
    actorUserId: "user_boundary_enforcement_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  const run = await runs.create({ id: "run_boundary_enforcement_unit_1", sessionId: "session_boundary_enforcement_unit_1", input: { type: "message", message: "verify boundary" } });
  const boundaryRecord = await repositories.runPermissionBoundaries.get(run.runPermissionBoundaryId);
  const runPermissionBoundary = storageBoundaryToRuntimeBoundary(boundaryRecord);
  const executor = new WaggleRuntimeToolExecutor(repositories, undefined, () => "2026-05-30T00:01:00.000Z");

  const allowed = await executor.execute({
    runId: run.id,
    sessionId: run.sessionId,
    packageId: run.packageRef.id,
    workspaceId: run.workspaceId,
    actorUserId: run.actorUserId,
    toolName: "sample.read",
    toolVersion: "unversioned",
    toolCallId: "tool_call_boundary_allowed_1",
    input: { query: "allowed", limit: 1 },
    runPermissionBoundary
  });
  assert.equal(allowed.status, "ok");

  const denied = await executor.execute({
    runId: run.id,
    sessionId: run.sessionId,
    packageId: run.packageRef.id,
    workspaceId: run.workspaceId,
    actorUserId: run.actorUserId,
    toolName: "shell.exec",
    toolVersion: "unversioned",
    toolCallId: "tool_call_boundary_denied_1",
    input: { command: "echo should-not-run" },
    runPermissionBoundary
  });
  assert.equal(denied.status, "deny");
  assert.equal(denied.reason, "protected_tool_family");
  const toolCalls = await repositories.toolCalls.list();
  assert.equal(toolCalls.find((toolCall) => toolCall.id === "tool_call_boundary_allowed_1")?.status, "executed");
  assert.equal(toolCalls.find((toolCall) => toolCall.id === "tool_call_boundary_denied_1")?.status, "denied");
  const decisions = await repositories.permissionDecisions.list();
  assert.equal(decisions.find((decision) => decision.toolCallId === "tool_call_boundary_allowed_1")?.decision, "allow");
  assert.equal(decisions.find((decision) => decision.toolCallId === "tool_call_boundary_denied_1")?.decision, "deny");
});

test("LocalRunExecutionService executes queued run through Tool Proxy to terminal success", async () => {
  let tick = 0;
  const now = () => `2026-05-30T00:00:${String(tick++).padStart(2, "0")}.000Z`;
  const { repositories, sessions, runs, runEvidence } = await createLifecycleServices(now);
  await sessions.create({
    id: "session_runtime_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_runtime_unit_1",
    workspaceId: "workspace_runtime_unit_1",
    actorUserId: "user_runtime_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" },
    metadata: { messages: [{ role: "user", content: "Find safe sample records" }] }
  });
  await runs.create({
    id: "run_runtime_unit_1",
    sessionId: "session_runtime_unit_1",
    input: { task: "Find safe sample records" }
  });

  const executions = new LocalRunExecutionService(repositories, { now });
  const result = await executions.executeRun({ runId: "run_runtime_unit_1", workerId: "worker_runtime_unit_1", poolId: "pool_runtime_unit_1" });

  assert.equal(result.run.status, "succeeded");
  assert.equal(result.runtimeResult.status, "completed");
  assert.equal(result.queue.status, "completed");
  assert.equal(result.lease.status, "released");
  assert.equal((await repositories.runQueue.get("run_queue_run_runtime_unit_1")).status, "completed");
  assert.equal((await repositories.workerLeases.get(result.lease.id)).status, "released");
  const heartbeat = await repositories.workerHeartbeats.get("heartbeat_worker_runtime_unit_1");
  assert.equal(heartbeat.status, "healthy");
  assert.deepEqual(heartbeat.activeRunIds, []);
  assert.equal(heartbeat.capacity.availableSlots, 1);

  const traceTypes = (await repositories.traceEvents.list()).filter((event) => event.runId === "run_runtime_unit_1").map((event) => event.type);
  assert.deepEqual(traceTypes, [
    "run.created",
    "run.session_resolved",
    "run.package_loaded",
    "provider_surface_resolved",
    "run.permission_boundary_compiled",
    "run.context_packed",
    "run.worker_scheduled",
    "run.started",
    "run.progress",
    "message.delta",
    "run.progress",
    "tool.call.started",
    "permission.decision.recorded",
    "tool.call.completed",
    "message.completed",
    "run.progress",
    "run.succeeded"
  ]);
  const toolCalls = await repositories.toolCalls.list();
  assert.equal(toolCalls[0].toolName, "sample.read");
  assert.equal(toolCalls[0].status, "executed");
  assert.equal((await repositories.permissionDecisions.list())[0].decision, "allow");
  assert.ok(result.run.resultSummary.finalText.includes("Local runtime completed run"));
  assert.equal(result.runtimeResult.usage.inputTokens, "Find safe sample records".length);
  const updatedSession = await repositories.agentSessions.get("session_runtime_unit_1");
  assert.ok(updatedSession.metadata.messages.some((message) => message.role === "assistant" && message.metadata.runId === "run_runtime_unit_1"));
  assert.equal((await repositories.outboxEvents.list()).find((event) => event.aggregateId === "run_runtime_unit_1")?.eventType, "run.succeeded");
  assert.equal((await repositories.callbackDeliveries.list()).find((delivery) => delivery.runId === "run_runtime_unit_1")?.status, "pending");
  const productEvents = await runEvidence.listProductRunEvents("run_runtime_unit_1");
  const productEventTypes = productEvents.map((event) => event.type);
  assert.ok(productEventTypes.includes("message.delta"));
  assert.ok(productEventTypes.includes("permission.decision.recorded"));
  assert.ok(productEventTypes.includes("tool.call.started"));
  assert.ok(productEventTypes.includes("tool.call.completed"));
  assert.ok(productEventTypes.includes("message.completed"));
  assert.deepEqual(productEvents.filter((event) => event.type === "run.progress").map((event) => Object.keys(event.payload).sort()), [
    ["lastProgressAt", "phase"],
    ["lastProgressAt", "phase"],
    ["lastProgressAt", "phase"]
  ]);
});

test("RunEvidenceRepositoryService coalesces concurrent cursor refreshes and does not replay trace history", async () => {
  const repositories = createInMemoryWaggleRepositories();
  await repositories.agentRuns.upsert({
    id: "run_projection_cursor_unit_1",
    sessionId: "session_projection_cursor_unit_1",
    status: "running",
    createdAt: "2026-07-22T00:00:00.000Z",
    updatedAt: "2026-07-22T00:00:00.000Z"
  });
  for (let sequence = 1; sequence <= 100; sequence += 1) {
    await repositories.traceEvents.create({
      id: `trace_projection_cursor_${sequence}`,
      runId: "run_projection_cursor_unit_1",
      sequence,
      timestamp: `2026-07-22T00:00:${String(sequence % 60).padStart(2, "0")}.000Z`,
      type: "run.progress",
      actor: "runtime",
      payload: { phase: "model", lastProgressAt: "2026-07-22T00:00:00.000Z" },
      redactionLevel: "full"
    });
  }
  const query = repositories.traceEvents.query.bind(repositories.traceEvents);
  let productQueries = 0;
  repositories.traceEvents.query = async (input) => {
    if (input.types === undefined) productQueries += 1;
    return query(input);
  };
  const evidence = new RunEvidenceRepositoryService(repositories);
  const initial = await Promise.all(Array.from({ length: 24 }, () => evidence.listProductRunEvents("run_projection_cursor_unit_1", 95)));
  assert.equal(productQueries, 1);
  assert.ok(initial.every((events) => events.length === 5 && events[0].sequence === 96));

  await new Promise((resolve) => setTimeout(resolve, 220));
  await Promise.all(Array.from({ length: 24 }, () => evidence.listProductRunEvents("run_projection_cursor_unit_1", 100)));
  assert.equal(productQueries, 2);
});

test("LocalRunExecutionService packs OpenCode-like session and project history into runtime input", async () => {
  let tick = 0;
  const now = () => `2026-05-30T00:10:${String(tick++).padStart(2, "0")}.000Z`;
  const { repositories, sessions, runs } = await createLifecycleServices(now);
  await seedProjectWithCapabilities(repositories, "project_context_history_unit_1", now);
  await sessions.create({
    id: "session_context_history_unit_1",
    projectId: "project_context_history_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_context_history_unit_1",
    workspaceId: "workspace_context_history_unit_1",
    actorUserId: "user_context_history_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" },
    metadata: { messages: [{ role: "user", content: "Original project request" }] }
  });

  await sessions.create({
    id: "session_context_history_project_unit_1",
    projectId: "project_context_history_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_context_history_project_unit_1",
    workspaceId: "workspace_context_history_unit_1",
    actorUserId: "user_context_history_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" },
    metadata: { messages: [{ role: "user", content: "Project sibling session request" }] }
  });
  await runs.create({ id: "run_context_history_project_unit_1", sessionId: "session_context_history_project_unit_1", input: { type: "message", message: "Sibling session project history" } });
  await new LocalRunExecutionService(repositories, { now }).executeRun({ runId: "run_context_history_project_unit_1", workerId: "worker_context_history_project_unit_1", poolId: "pool_context_history_unit_1" });

  await runs.create({ id: "run_context_history_unit_1", sessionId: "session_context_history_unit_1", input: { type: "message", message: "First run should create tool history" } });
  await new LocalRunExecutionService(repositories, { now }).executeRun({ runId: "run_context_history_unit_1", workerId: "worker_context_history_unit_1", poolId: "pool_context_history_unit_1" });
  await sessions.compact("session_context_history_unit_1");

  await runs.create({
    id: "run_context_history_unit_2",
    sessionId: "session_context_history_unit_1",
    input: { type: "message", message: "Second run should resume context" },
    contextPatch: { currentFile: "src/index.ts", selectedText: "resume me" }
  });
  let capturedContextMessages = [];
  const capturingAdapter = {
    id: "capturing-runtime",
    kind: "mock",
    execute: async (input) => {
      capturedContextMessages = input.contextMessages;
      return { runId: input.runId, status: "completed", finalText: "captured context" };
    },
    health: async () => ({ id: "capturing-runtime", healthy: true, metadata: {} })
  };
  await new LocalRunExecutionService(repositories, { now, runtimeAdapter: capturingAdapter }).executeRun({ runId: "run_context_history_unit_2", workerId: "worker_context_history_unit_2", poolId: "pool_context_history_unit_2" });

  const contextText = capturedContextMessages.map((message) => message.content).join("\n");
  assert.match(contextText, /Original project request/);
  assert.match(contextText, /Session summary for resume/);
  assert.match(contextText, /First run should create tool history/);
  assert.match(contextText, /Project history from session session_context_history_project_unit_1/);
  assert.match(contextText, /Sibling session project history/);
  assert.match(contextText, /Prior tool calls\/results/);
  assert.match(contextText, /Local runtime completed run/);
  assert.match(contextText, /Current run context patch/);
  assert.match(contextText, /selectedText/);
});

test("LocalRunExecutionService carries persisted RunModelSurface settings into the runtime", async () => {
  const services = await createLifecycleServices();
  const { runId, sessionId } = await createRuntimeTestRun(services, "runtime_model_settings", "use a bounded low-reasoning model call");
  const surfaceId = `rms_${runId}`;
  await services.repositories.runModelSurfaces.upsert({
    id: surfaceId,
    runId,
    sessionId,
    agentPackageId: "sample.assistant",
    actorRef: "user_runtime_model_settings",
    providerId: "zai",
    modelId: "glm-5.2",
    credentialSource: "none",
    settings: { temperature: 0.1, maxOutputTokens: 2048, reasoningEffort: "low" },
    resolvedFrom: ["run_model_request"],
    policyHash: "sha256:model-settings",
    resolvedAt: "2026-05-30T00:00:00.000Z",
    explain: []
  });
  const storedRun = await services.repositories.agentRuns.get(runId);
  await services.repositories.agentRuns.upsert({
    ...storedRun,
    runModelSurfaceId: surfaceId,
    model: { providerId: "zai", model: "glm-5.2", thinkingLevel: "medium" }
  });
  let capturedModel;
  const result = await new LocalRunExecutionService(services.repositories, {
    runtimeAdapter: {
      id: "model-settings-runtime",
      kind: "mock",
      execute: async (input) => {
        capturedModel = input.model;
        return { runId: input.runId, status: "completed", finalText: "settings captured" };
      }
    }
  }).executeRun({ runId, workerId: "worker_runtime_model_settings", poolId: "pool_runtime_model_settings" });
  assert.equal(result.run.status, "succeeded");
  assert.deepEqual(capturedModel.settings, { temperature: 0.1, maxOutputTokens: 2048, reasoningEffort: "low" });
});

test("LocalRunExecutionService propagates cancellation and timeout to running adapters", async () => {
  let tick = 0;
  const now = () => `2026-05-30T00:15:${String(tick++).padStart(2, "0")}.000Z`;
  const { repositories, sessions, runs } = await createLifecycleServices(now);
  await sessions.create({
    id: "session_runtime_cancel_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_runtime_cancel_unit_1",
    workspaceId: "workspace_runtime_cancel_unit_1",
    actorUserId: "user_runtime_cancel_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  await runs.create({ id: "run_runtime_cancel_unit_1", sessionId: "session_runtime_cancel_unit_1", input: { type: "message", message: "cancel me" } });

  let startedCancelRun;
  const cancelStarted = new Promise((resolve) => {
    startedCancelRun = resolve;
  });
  let cancelSignalAborted = false;
  const cancellableAdapter = {
    id: "cancellable-runtime",
    kind: "mock",
    execute: async (input) => {
      startedCancelRun();
      await new Promise((resolve) => input.abortSignal.addEventListener("abort", resolve, { once: true }));
      cancelSignalAborted = input.abortSignal.aborted;
      return { runId: input.runId, status: "cancelled", error: "adapter_observed_cancel" };
    }
  };
  const executions = new LocalRunExecutionService(repositories, { now, runtimeAdapter: cancellableAdapter });
  const executing = executions.executeRun({ runId: "run_runtime_cancel_unit_1", workerId: "worker_runtime_cancel_unit_1", poolId: "pool_runtime_cancel_unit_1" });
  await cancelStarted;
  const cancelled = await executions.cancelRun("run_runtime_cancel_unit_1", "user requested cancellation");
  const cancelResult = await executing;
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelResult.run.status, "cancelled");
  assert.equal(cancelSignalAborted, true);
  assert.equal((await repositories.runQueue.get("run_queue_run_runtime_cancel_unit_1")).status, "cancelled");
  assert.equal((await repositories.traceEvents.list()).filter((event) => event.runId === "run_runtime_cancel_unit_1" && event.type === "run.cancelled").length, 1);

  await sessions.create({
    id: "session_runtime_timeout_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_runtime_timeout_unit_1",
    workspaceId: "workspace_runtime_timeout_unit_1",
    actorUserId: "user_runtime_timeout_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  await runs.create({ id: "run_runtime_timeout_unit_1", sessionId: "session_runtime_timeout_unit_1", input: { type: "message", message: "timeout me" } });
  const timeoutAdapter = {
    id: "timeout-runtime",
    kind: "mock",
    execute: async (input) => {
      await new Promise((resolve) => input.abortSignal.addEventListener("abort", resolve, { once: true }));
      return { runId: input.runId, status: "cancelled", error: "adapter_observed_timeout" };
    }
  };
  const timeoutResult = await new LocalRunExecutionService(repositories, { now, runtimeAdapter: timeoutAdapter, defaultRunTimeoutMs: 5 }).executeRun({ runId: "run_runtime_timeout_unit_1", workerId: "worker_runtime_timeout_unit_1", poolId: "pool_runtime_timeout_unit_1" });
  assert.equal(timeoutResult.run.status, "expired");
  assert.equal(timeoutResult.run.failure.code, "run_expired");
  assert.equal((await repositories.runQueue.get("run_queue_run_runtime_timeout_unit_1")).status, "expired");
  assert.equal((await repositories.traceEvents.list()).filter((event) => event.runId === "run_runtime_timeout_unit_1" && event.type === "run.expired").length, 1);
});

test("LocalRunExecutionService watchdog terminalizes stalled, reset, denied, and lost-worker runs", async () => {
  const services = await createLifecycleServices(() => new Date().toISOString());

  const confirmationRun = await createRuntimeTestRun(services, "watchdog_confirmation_wait", "wait for confirmation");
  const confirmationAdapter = {
    id: "confirmation-wait-runtime",
    kind: "mock",
    execute: async (input) => {
      const run = await services.repositories.agentRuns.get(input.runId);
      await services.repositories.agentRuns.upsert({ ...run, status: "waiting_for_confirmation", updatedAt: new Date().toISOString() });
      await new Promise((resolve) => setTimeout(resolve, 35));
      return { runId: input.runId, status: "completed", finalText: "confirmation resumed" };
    }
  };
  const confirmationResult = await new LocalRunExecutionService(services.repositories, {
    runtimeAdapter: confirmationAdapter,
    defaultRunTimeoutMs: 200,
    defaultRunProgressTimeoutMs: 15
  }).executeRun({ runId: confirmationRun.runId, workerId: "worker_watchdog_confirmation", poolId: "pool_watchdog" });
  assert.equal(confirmationResult.run.status, "succeeded");

  const hardTimeoutRun = await createRuntimeTestRun(services, "watchdog_hard_timeout", "ignore abort forever");
  const hardTimeoutAdapter = {
    id: "non-cooperative-runtime",
    kind: "mock",
    execute: async () => new Promise(() => undefined)
  };
  const hardTimeoutResult = await new LocalRunExecutionService(services.repositories, {
    runtimeAdapter: hardTimeoutAdapter,
    defaultRunTimeoutMs: 20,
    defaultRunProgressTimeoutMs: 200
  }).executeRun({ runId: hardTimeoutRun.runId, workerId: "worker_watchdog_hard", poolId: "pool_watchdog" });
  assert.equal(hardTimeoutResult.run.status, "expired");
  assert.equal(hardTimeoutResult.lease.status, "released");
  assert.match(hardTimeoutResult.run.failure.reason, /run_timeout_expired/);
  assert.equal((await services.sessions.summary(hardTimeoutRun.sessionId)).lastRunStatus, "expired");
  assert.ok((await services.runEvidence.listProductRunEvents(hardTimeoutRun.runId)).some((event) => event.type === "run.expired"));

  const progressRun = await createRuntimeTestRun(services, "watchdog_progress_timeout", "emit once then stall");
  const progressAdapter = {
    id: "stalled-stream-runtime",
    kind: "mock",
    execute: async (input) => {
      await input.eventSink.emit({ id: "ignored", runId: input.runId, type: "message.delta", sequence: 1, timestamp: new Date().toISOString(), actor: "model", payload: { delta: "partial" }, redactionLevel: "partial" });
      return new Promise(() => undefined);
    }
  };
  const progressResult = await new LocalRunExecutionService(services.repositories, {
    runtimeAdapter: progressAdapter,
    defaultRunTimeoutMs: 500,
    defaultRunProgressTimeoutMs: 20
  }).executeRun({ runId: progressRun.runId, workerId: "worker_watchdog_progress", poolId: "pool_watchdog" });
  assert.equal(progressResult.run.status, "expired");
  assert.match(progressResult.run.failure.reason, /run_progress_timeout/);
  const progressTypes = (await services.repositories.traceEvents.list()).filter((event) => event.runId === progressRun.runId).map((event) => event.type);
  assert.ok(progressTypes.includes("message.delta"));
  assert.equal(progressTypes.at(-1), "run.expired");

  const resetRun = await createRuntimeTestRun(services, "watchdog_provider_reset", "provider reset");
  const resetAdapter = {
    id: "provider-reset-runtime",
    kind: "mock",
    execute: async () => { throw new Error("UND_ERR_SOCKET provider reset token=secret-value"); }
  };
  const resetResult = await new LocalRunExecutionService(services.repositories, { runtimeAdapter: resetAdapter }).executeRun({
    runId: resetRun.runId,
    workerId: "worker_watchdog_reset",
    poolId: "pool_watchdog"
  });
  assert.equal(resetResult.run.status, "failed");
  assert.equal(resetResult.run.failure.retryable, true);
  assert.equal(resetResult.run.failure.reason.includes("secret-value"), false);
  assert.equal(resetResult.lease.status, "released");

  const deniedRun = await createRuntimeTestRun(services, "watchdog_denied_timeout", "deny shell then stall");
  const deniedAdapter = {
    id: "denied-then-stalled-runtime",
    kind: "mock",
    execute: async (input) => {
      const denied = await input.toolExecutor.execute({
        runId: input.runId,
        sessionId: input.sessionId,
        packageId: input.packageId,
        workspaceId: input.workspaceId,
        actorUserId: input.actorUserId,
        toolName: "shell.exec",
        toolVersion: "unversioned",
        toolCallId: `tool_call_${input.runId}`,
        input: { command: "echo denied" },
        runPermissionBoundary: input.runPermissionBoundary,
        signal: input.abortSignal
      });
      assert.equal(denied.status, "deny");
      return new Promise(() => undefined);
    }
  };
  const deniedResult = await new LocalRunExecutionService(services.repositories, {
    runtimeAdapter: deniedAdapter,
    defaultRunTimeoutMs: 500,
    defaultRunProgressTimeoutMs: 20
  }).executeRun({ runId: deniedRun.runId, workerId: "worker_watchdog_denied", poolId: "pool_watchdog" });
  assert.equal(deniedResult.run.status, "expired");
  assert.ok((await services.repositories.traceEvents.list()).some((event) => event.runId === deniedRun.runId && event.type === "tool.call.denied"));

  const lostRun = await createRuntimeTestRun(services, "watchdog_worker_lost", "lost worker");
  const staleRun = await services.repositories.agentRuns.get(lostRun.runId);
  const staleQueue = await services.repositories.runQueue.get(`run_queue_${lostRun.runId}`);
  await services.repositories.agentRuns.upsert({ ...staleRun, status: "running", workerId: "worker_lost", startedAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
  await services.repositories.runQueue.upsert({ ...staleQueue, status: "running", leaseId: "lease_worker_lost", updatedAt: "2026-01-01T00:00:00.000Z" });
  await services.repositories.workerLeases.upsert({
    id: "lease_worker_lost",
    workerId: "worker_lost",
    runId: lostRun.runId,
    poolId: "pool_watchdog",
    status: "active",
    acquiredAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T00:01:00.000Z",
    heartbeatAt: "2026-01-01T00:00:00.000Z",
    metadata: { runner: "lost" }
  });
  const reaper = new LocalRunExecutionService(services.repositories);
  const reaped = await reaper.reapExpiredRuns();
  assert.equal(reaped.find((run) => run.id === lostRun.runId)?.status, "expired");
  assert.equal((await services.repositories.workerLeases.get("lease_worker_lost")).status, "expired");
  assert.equal((await services.repositories.runQueue.get(`run_queue_${lostRun.runId}`)).status, "expired");
  assert.equal((await services.sessions.summary(lostRun.sessionId)).lastRunStatus, "expired");
});

test("AgentRun cancellation and failure paths are terminal and sanitize evidence", async () => {
  const { repositories, sessions, runs } = await createLifecycleServices(() => "2026-05-30T00:00:00.000Z");
  await sessions.create({
    id: "session_lifecycle_unit_2",
    productId: "sample-product",
    productSessionId: "product_session_lifecycle_unit_2",
    workspaceId: "workspace_lifecycle_unit_2",
    actorUserId: "user_lifecycle_unit_2",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  await runs.create({ id: "run_lifecycle_unit_2", sessionId: "session_lifecycle_unit_2" });

  const failed = await runs.fail("run_lifecycle_unit_2", "provider token=secret-value failed", true);
  assert.equal(failed.status, "failed");
  assert.equal(failed.failure.reason, "provider token=[redacted] failed");
  assert.equal((await repositories.runQueue.get("run_queue_run_lifecycle_unit_2")).status, "failed");
  assert.equal((await repositories.traceEvents.list()).find((event) => event.type === "run.failed").sequence, 8);
  assert.equal((await repositories.outboxEvents.list()).find((event) => event.aggregateId === "run_lifecycle_unit_2")?.eventType, "run.failed");
  assert.equal((await repositories.callbackDeliveries.list()).find((delivery) => delivery.runId === "run_lifecycle_unit_2")?.status, "pending");
  await assert.rejects(() => runs.cancel("run_lifecycle_unit_2"), { name: "AgentRunAlreadyTerminalError" });

  await sessions.create({
    id: "session_lifecycle_unit_3",
    productId: "sample-product",
    productSessionId: "product_session_lifecycle_unit_3",
    workspaceId: "workspace_lifecycle_unit_3",
    actorUserId: "user_lifecycle_unit_3",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  await runs.create({ id: "run_lifecycle_unit_3", sessionId: "session_lifecycle_unit_3" });
  const cancelled = await runs.cancel("run_lifecycle_unit_3", "user provided secret=my-secret-value");
  assert.equal(cancelled.failure.reason, "user provided secret=[redacted]");

  await sessions.create({
    id: "session_lifecycle_unit_4",
    productId: "sample-product",
    productSessionId: "product_session_lifecycle_unit_4",
    workspaceId: "workspace_lifecycle_unit_4",
    actorUserId: "user_lifecycle_unit_4",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  await runs.create({ id: "run_lifecycle_unit_4", sessionId: "session_lifecycle_unit_4" });
  const expired = await runs.expire("run_lifecycle_unit_4", "timeout with password=plain-text");
  assert.equal(expired.failure.reason, "timeout with password=[redacted]");
});

test("accepted Runs expire without execute intent and terminal races never revive scheduling", async () => {
  let timestamp = "2026-05-30T00:00:00.000Z";
  const now = () => timestamp;
  const services = await createLifecycleServices(now);
  const queued = await createRuntimeTestRun(services, "execute_intent_expiry", "accepted but not executed");
  const executions = new LocalRunExecutionService(services.repositories, { now });

  timestamp = "2026-05-30T00:14:59.000Z";
  assert.deepEqual(await executions.reapExpiredRuns(), []);
  assert.equal((await services.repositories.agentRuns.get(queued.runId)).status, "worker_scheduled");

  timestamp = "2026-05-30T00:15:01.000Z";
  const expired = await executions.reapExpiredRuns();
  assert.equal(expired.find((run) => run.id === queued.runId)?.failure.reason, "run_execute_intent_expired:900000ms");
  assert.equal((await services.repositories.runQueue.get(`run_queue_${queued.runId}`)).status, "expired");
  assert.equal((await services.sessions.listRuns(queued.sessionId)).at(-1).status, "expired");
  assert.equal((await services.runEvidence.listProductRunEvents(queued.runId)).filter((event) => event.type === "run.expired").length, 1);
  await assert.rejects(() => executions.executeRun({ runId: queued.runId }), /not schedulable/);

  timestamp = "2026-05-30T01:00:00.000Z";
  const cancelRace = await createRuntimeTestRun(services, "execute_intent_cancel_race", "cancel race");
  timestamp = "2026-05-30T01:15:01.000Z";
  await Promise.allSettled([
    executions.reapExpiredRuns(),
    services.runs.cancel(cancelRace.runId, "cancelled_by_user")
  ]);
  const cancelRaceRecord = await services.repositories.agentRuns.get(cancelRace.runId);
  assert.ok(["cancelled", "expired"].includes(cancelRaceRecord.status));
  const cancelRaceEvents = (await services.runEvidence.listProductRunEvents(cancelRace.runId)).filter((event) => ["run.cancelled", "run.expired"].includes(event.type));
  assert.equal(cancelRaceEvents.length, 1);
  assert.equal((await services.repositories.runQueue.get(`run_queue_${cancelRace.runId}`)).status, cancelRaceRecord.status);

  timestamp = "2026-05-30T02:00:00.000Z";
  const executeRace = await createRuntimeTestRun(services, "execute_intent_execute_race", "execute race");
  timestamp = "2026-05-30T02:15:01.000Z";
  await Promise.allSettled([
    executions.reapExpiredRuns(),
    executions.executeRun({ runId: executeRace.runId, workerId: "worker_execute_intent_race", poolId: "pool_execute_intent_race" })
  ]);
  const executeRaceRecord = await services.repositories.agentRuns.get(executeRace.runId);
  assert.ok(["expired", "succeeded"].includes(executeRaceRecord.status));
  const executeRaceEvents = (await services.runEvidence.listProductRunEvents(executeRace.runId)).filter((event) => ["run.expired", "run.succeeded"].includes(event.type));
  assert.equal(executeRaceEvents.length, 1);
  assert.equal((await services.repositories.runQueue.get(`run_queue_${executeRace.runId}`)).status, executeRaceRecord.status);
});

test("CallbackDeliveryService delivers pending callbacks and records retry evidence", async () => {
  const { repositories, sessions, runs } = await createLifecycleServices(() => "2026-05-30T00:20:00.000Z");
  await sessions.create({
    id: "session_callback_delivery_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_callback_delivery_unit_1",
    workspaceId: "workspace_callback_delivery_unit_1",
    actorUserId: "user_callback_delivery_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  await runs.create({ id: "run_callback_delivery_unit_1", sessionId: "session_callback_delivery_unit_1" });
  await runs.fail("run_callback_delivery_unit_1", "callback test failure", true);

  const deliveredCalls = [];
  const deliveryService = new CallbackDeliveryService(repositories, {
    now: () => "2026-05-30T00:20:01.000Z",
    hmacSecret: "callback-hmac-secret",
    fetch: async (url, init) => {
      deliveredCalls.push({ url, init, body: JSON.parse(init.body), rawBody: init.body });
      return { ok: true, status: 200, text: async () => "ok" };
    }
  });
  const delivered = await deliveryService.deliverNext();
  assert.equal(delivered.status, "delivered");
  assert.equal(deliveredCalls[0].url, productIntegrationManifest.callback.url);
  assert.equal(deliveredCalls[0].init.headers["x-waggle-delivery-id"], delivered.deliveryId);
  assert.equal(deliveredCalls[0].init.headers["x-waggle-event-id"], delivered.outboxEventId);
  assert.equal(deliveredCalls[0].init.headers["x-waggle-event-type"], "run.failed");
  assert.equal(deliveredCalls[0].init.headers["x-waggle-timestamp"], "2026-05-30T00:20:01.000Z");
  assert.equal(deliveredCalls[0].init.headers["x-waggle-signature"], `sha256=${createHmac("sha256", "callback-hmac-secret").update(`2026-05-30T00:20:01.000Z.${deliveredCalls[0].rawBody}`).digest("hex")}`);
  assert.equal(deliveredCalls[0].body.kind, "waggle.callback");
  assert.equal(deliveredCalls[0].body.deliveryId, delivered.deliveryId);
  assert.equal(deliveredCalls[0].body.outboxEventId, delivered.outboxEventId);
  assert.equal(deliveredCalls[0].body.eventType, "run.failed");
  assert.equal(deliveredCalls[0].body.event.runId, "run_callback_delivery_unit_1");
  assert.equal((await repositories.outboxEvents.get(delivered.outboxEventId)).status, "delivered");

  await sessions.create({
    id: "session_callback_delivery_unit_2",
    productId: "sample-product",
    productSessionId: "product_session_callback_delivery_unit_2",
    workspaceId: "workspace_callback_delivery_unit_2",
    actorUserId: "user_callback_delivery_unit_2",
    packageRef: { id: "sample.assistant", version: "0.7.0" }
  });
  await runs.create({ id: "run_callback_delivery_unit_2", sessionId: "session_callback_delivery_unit_2" });
  await runs.fail("run_callback_delivery_unit_2", "callback retry failure", true);
  const failingDeliveryService = new CallbackDeliveryService(repositories, {
    now: () => "2026-05-30T00:20:02.000Z",
    hmacSecret: "callback-hmac-secret",
    fetch: async () => ({ ok: false, status: 503, text: async () => "unavailable" })
  });
  const failed = await failingDeliveryService.deliverNext();
  assert.equal(failed.status, "failed");
  assert.match(failed.lastError, /callback_http_503/);
  const failedAgain = await new CallbackDeliveryService(repositories, {
    now: () => "2026-05-30T00:20:05.000Z",
    hmacSecret: "callback-hmac-secret",
    fetch: async () => ({ ok: false, status: 503, text: async () => "unavailable" })
  }).deliverNext();
  assert.equal(failedAgain.status, "failed");
  const deadLetter = await new CallbackDeliveryService(repositories, {
    now: () => "2026-05-30T00:20:10.000Z",
    hmacSecret: "callback-hmac-secret",
    fetch: async () => ({ ok: false, status: 503, text: async () => "unavailable" })
  }).deliverNext();
  assert.equal(deadLetter.status, "dead_letter");
  assert.equal((await repositories.outboxEvents.get(deadLetter.outboxEventId)).status, "dead_letter");
});

test("SessionWorld exposes active boundaries, available tools, and compaction without deleting trace", async () => {
  const { repositories, sessions, runs } = await createLifecycleServices();
  await sessions.create({
    id: "session_world_unit_1",
    productId: "sample-product",
    productSessionId: "product_session_world_unit_1",
    workspaceId: "workspace_world_unit_1",
    actorUserId: "user_world_unit_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" },
    metadata: { messages: [{ role: "user", content: "hello" }] }
  });
  const run = await runs.create({ id: "run_world_unit_1", sessionId: "session_world_unit_1" });

  const beforeTraceCount = (await repositories.traceEvents.list()).length;
  const compacted = await sessions.compact("session_world_unit_1");
  assert.equal(compacted.metadata.sessionSummary.runCount, 1);
  assert.equal((await repositories.traceEvents.list()).length, beforeTraceCount);

  const sessionWorld = await sessions.sessionWorld("session_world_unit_1");
  assert.equal(sessionWorld.environment.type, "product_api");
  assert.ok(sessionWorld.permissionState.activeRunPermissionBoundaryIds.includes(run.runPermissionBoundaryId));
  assert.ok(sessionWorld.availableTools.some((tool) => tool.name === "sample.read"));
  assert.deepEqual(sessionWorld.context.messages, [{ role: "user", content: "hello" }]);
});

function storageBoundaryToRuntimeBoundary(record) {
  return {
    kind: "RunPermissionBoundary",
    boundaryId: record.boundaryId,
    runId: record.runId,
    sessionId: record.sessionId,
    packageId: record.packageId,
    productId: record.productId,
    workspaceId: record.workspaceId,
    actorUserId: record.actorUserId,
    packageVersion: record.packageVersion,
    environmentRef: record.environmentRef,
    allowedTools: record.allowedTools,
    deniedTools: record.deniedTools,
    askTools: record.askTools,
    confirmationRules: record.confirmationRules,
    sandboxRules: record.sandboxRules,
    auditRequired: record.auditRequired,
    policyHash: record.policyHash,
    compiledAt: record.compiledAt,
    expiresAt: record.expiresAt
  };
}
