import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import {
  AgentRunRepositoryService,
  AgentSessionRepositoryService,
  CallbackDeliveryService,
  HttpProductToolProviderClient,
  ProjectService,
  RunEvidenceRepositoryService,
  RunPermissionBoundaryRepositoryService,
  WaggleRuntimeToolExecutor,
  WorkspaceManager,
  createInMemoryWaggleRepositories
} from "../packages/core/dist/index.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const manifest = readJson("../examples/sample-agent-package/agent.package.json");
const productIntegrationManifest = readJson("../config/product-integration.sample.json");
const toolRegistry = readJson("../config/tool-registry.sample.json");

async function waitForTrace(repositories, predicate) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const found = (await repositories.traceEvents.list()).find(predicate);
    if (found !== undefined) return found;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("Timed out waiting for trace event");
}

async function createToolExecutorFixture({ packageManifest = manifest, productIntegration = productIntegrationManifest, productToolProvider, now = () => "2026-05-31T00:00:00.000Z", workspaceRoot, managedWorkspaceParent, staleWorkspaceLayout = false } = {}) {
  const repositories = createInMemoryWaggleRepositories();
  await repositories.agentPackages.upsert(packageManifest);
  for (const tool of toolRegistry.tools) {
    await repositories.toolDefinitions.upsert(tool);
  }
  await repositories.productIntegrations.upsert({
    kind: "ProductIntegrationRegistryRecord",
    productId: productIntegration.productId,
    manifest: productIntegration,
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
  let projectId;
  let workspaceId = "workspace_tool_executor_1";
  if (workspaceRoot !== undefined || managedWorkspaceParent !== undefined) {
    const projects = new ProjectService({ repositories, idFactory: () => "prj_tool_executor_1", clock: now });
    const filesystem = workspaceRoot !== undefined
      ? { driver: "process_local", placement: "desktop_local", rootRef: workspaceRoot, accessMode: "staged_write", shellMode: "ask" }
      : { driver: "managed_workspace", placement: "server_managed", accessMode: "staged_write", shellMode: "allow" };
    const created = await projects.create({ displayName: "Tool Executor Workspace", templateId: "desktop-default", filesystem });
    const manager = new WorkspaceManager({ repositories, dataRoot: managedWorkspaceParent, idFactory: () => "workspace_tool_executor_1", clock: now });
    const resolved = await manager.resolveProjectWorkspace({ projectId: created.project.id, purpose: "run" });
    projectId = resolved.project.id;
    workspaceId = resolved.workspace.id;
    if (staleWorkspaceLayout) {
      const { rootPath: _rootPath, canonicalRoot: _canonicalRoot, ...staleWorkspace } = resolved.workspace;
      await repositories.workspaces.upsert({
        ...staleWorkspace,
        rootUri: `waggle://legacy/${resolved.workspace.id}`,
        updatedAt: now()
      });
    }
  }
  await sessions.create({
    id: "session_tool_executor_1",
    ...(projectId === undefined ? {} : { projectId }),
    productId: productIntegration.productId,
    productSessionId: "product_session_tool_executor_1",
    workspaceId,
    actorUserId: "user_tool_executor_1",
    packageRef: { id: packageManifest.packageId, version: packageManifest.version }
  });
  let run = await runs.create({ id: "run_tool_executor_1", sessionId: "session_tool_executor_1", ...(projectId === undefined ? {} : { projectId }) });
  if (projectId !== undefined) {
    const workspace = await repositories.workspaces.get(workspaceId);
    assert.ok(workspace);
    const manager = new WorkspaceManager({ repositories, dataRoot: managedWorkspaceParent, idFactory: (prefix) => `${prefix}_tool_executor_1`, clock: now });
    const view = await manager.createRunWorkspaceView({ id: "rwv_tool_executor_1", project: await repositories.projects.get(projectId), workspace, runId: run.id });
    run = { ...run, workspaceViewId: view.id };
    await repositories.agentRuns.upsert(run);
  }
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

test("RuntimeToolExecutor invokes RunProviderSurface tools through HTTP Provider Protocol", async () => {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "waggle-provider-tool-"));
  const providerTokenEnv = "WAGGLE_TEST_RUNTIME_PROVIDER_TOKEN";
  const previousProviderToken = process.env[providerTokenEnv];
  process.env[providerTokenEnv] = "runtime-provider-token";
  const providerCalls = [];
  const providerServer = createServer((request, response) => {
    if (request.method !== "POST" || request.url !== "/waggle-provider/v1/tools/invoke") {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "not_found" }));
      return;
    }
    if (request.headers.authorization !== "Bearer runtime-provider-token") {
      response.writeHead(401, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    let body = "";
    request.on("data", (chunk) => { body += String(chunk); });
    request.on("end", () => {
      const envelope = JSON.parse(body);
      providerCalls.push(envelope);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({
        requestId: envelope.requestId,
        status: "ok",
        output: { toolCallId: envelope.payload.toolCallId, result: { matches: [{ id: "provider_match_1" }] }, resultSchemaHash: "sha256:test" },
        producedAt: "2026-05-31T00:00:00.000Z"
      }));
    });
  });
  await new Promise((resolve) => providerServer.listen(0, "127.0.0.1", resolve));
  const providerPort = providerServer.address().port;
  try {
    const productToolProvider = { call: async () => { throw new Error("legacy product tool provider should not be called for RunProviderSurface tools"); } };
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ workspaceRoot, productToolProvider });
    const readTool = await repositories.toolDefinitions.get("sample.read");
    assert.ok(readTool);
    await repositories.toolDefinitions.upsert({ ...readTool, implementationType: "product_provider", providerRef: "provider-test" });
    await repositories.providerInstallations.upsert({
      id: "pinst_runtime_tool_1",
      providerId: "provider-test",
      providerVersion: "0.1.0",
      externalSystemId: "provider-test-runtime",
      status: "active",
      authRef: `env://${providerTokenEnv}`,
      transport: { protocol: "http", baseUrl: `http://127.0.0.1:${providerPort}`, toolsInvokePath: "/waggle-provider/v1/tools/invoke", auth: { mode: "service_token", credentialScope: "provider_transport_only" } },
      health: { status: "healthy" },
      createdAt: "2026-05-31T00:00:00.000Z",
      updatedAt: "2026-05-31T00:00:00.000Z"
    });
    await repositories.runProviderSurfaces.upsert({
      id: "rps_runtime_tool_1",
      runId: run.id,
      projectId: run.projectId ?? "prj_runtime_tool_1",
      sessionId: run.sessionId,
      agentPackageId: run.packageRef.id,
      actorRef: run.actorUserId,
      providerInstallations: [{ installationId: "pinst_runtime_tool_1", providerId: "provider-test", providerVersion: "0.1.0", healthAtResolution: "healthy" }],
      tools: [{ toolName: "sample.read", providerId: "provider-test", providerInstallationId: "pinst_runtime_tool_1", inputSchemaHash: "sha256:input", outputSchemaHash: "sha256:output", effect: "read", riskLevel: "low", defaultDecision: "allow", confirmationOwner: "none", idempotencyRequired: false, agentCallable: true }],
      contexts: [],
      callbacks: [],
      confirmations: [],
      policyHash: "sha256:policy",
      providerSchemaHash: "sha256:provider",
      resolvedAt: "2026-05-31T00:00:00.000Z",
      expiresAt: "2026-05-31T00:10:00.000Z",
      explain: [{ code: "test_surface", level: "info", message: "test provider surface" }]
    });
    const boundaryWithProviderSurface = { ...runPermissionBoundary, providerRules: { runProviderSurfaceId: "rps_runtime_tool_1", allowedTools: ["sample.read"], deniedTools: [], confirmationRequiredTools: [], allowedContexts: [], allowedCallbacks: [], confirmationOwnerByTool: { "sample.read": "none" } } };

    const result = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary: boundaryWithProviderSurface,
      toolName: "sample.read",
      toolCallId: "tool_call_provider_protocol_1",
      input: { query: "provider protocol" }
    }));

    assert.equal(result.status, "ok");
    assert.deepEqual(result.output.matches, [{ id: "provider_match_1" }]);
    assert.equal(providerCalls.length, 1);
    assert.equal(providerCalls[0].payload.toolName, "sample.read");
    assert.equal(providerCalls[0].runRef.runProviderSurfaceId, "rps_runtime_tool_1");
    assert.equal(providerCalls[0].runRef.runPermissionBoundaryId, runPermissionBoundary.boundaryId);
    const invocationRecord = await repositories.providerInvocationRecords.get("pinv_tool_call_provider_protocol_1");
    assert.ok(invocationRecord);
    assert.equal(invocationRecord.providerInstallationId, "pinst_runtime_tool_1");
  } finally {
    if (previousProviderToken === undefined) delete process.env[providerTokenEnv];
    else process.env[providerTokenEnv] = previousProviderToken;
    await new Promise((resolve) => providerServer.close(resolve));
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test("RuntimeToolExecutor executes governed Workspace tools through Workspace Guard", async () => {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "waggle-workspace-tools-"));
  try {
    writeFileSync(join(workspaceRoot, "notes.md"), "hello workspace\nneedle line\n", "utf8");
    writeFileSync(join(workspaceRoot, ".env"), "TOKEN=secret", "utf8");
    writeFileSync(join(workspaceRoot, "binary.dat"), Buffer.from([0, 1, 2, 3]));
    writeFileSync(join(workspaceRoot, "oversized.txt"), "x".repeat(129 * 1024), "utf8");
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ workspaceRoot });
    assert.ok(runPermissionBoundary.sandboxRules.some((rule) => rule.profileRef === "product-api-no-sandbox" && rule.scope === "none"));

    const readResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.read",
      toolCallId: "tool_call_workspace_read_1",
      input: { path: "notes.md" }
    }));
    assert.equal(readResult.status, "ok");
    assert.equal(readResult.output.path, "notes.md");
    assert.match(readResult.output.content, /hello workspace/);
    assert.match(readResult.output.contentHash, /^sha256:/);

    const secretResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.read",
      toolCallId: "tool_call_workspace_secret_1",
      input: { path: ".env" }
    }));
    assert.equal(secretResult.status, "deny");
    assert.equal(secretResult.reason, "secret_path_denied");

    const searchResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.search",
      toolCallId: "tool_call_workspace_search_1",
      input: { query: "needle" }
    }));
    assert.equal(searchResult.status, "ok");
    assert.deepEqual(searchResult.output.matches.map((match) => match.path), ["notes.md"]);

    const artifactResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.artifact.create",
      toolCallId: "tool_call_workspace_artifact_1",
      input: { title: "Summary", kind: "markdown", content: "# Summary" }
    }));
    assert.equal(artifactResult.status, "ok");
    assert.equal(artifactResult.output.artifactId, "artifact_tool_call_workspace_artifact_1");
    assert.match(artifactResult.output.contentHash, /^sha256:/);

    const evidence = new RunEvidenceRepositoryService(repositories);
    const patchExecution = executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.patch",
      toolCallId: "tool_call_workspace_patch_1",
      input: {
        patchText: "--- a/notes.md\n+++ b/notes.md\n@@ -1,2 +1,2 @@\n-hello workspace\n+hello governed workspace\n needle line"
      }
    }));
    const patchConfirmation = await waitForTrace(repositories, (event) => event.type === "confirmation.required" && event.payload.toolCallId === "tool_call_workspace_patch_1");
    assert.match(readFileSync(join(workspaceRoot, "notes.md"), "utf8"), /hello workspace/);
    const patchSnapshot = await repositories.workspaceDiffSnapshots.get("diff_tool_call_workspace_patch_1");
    assert.ok(patchSnapshot);
    assert.equal(patchSnapshot.contentAvailable, true);
    assert.equal(patchSnapshot.files[0].path, "notes.md");
    assert.equal(patchSnapshot.files[0].additions, 1);
    assert.equal(patchSnapshot.files[0].deletions, 1);
    assert.match(patchSnapshot.files[0].beforeContent, /hello workspace/);
    assert.match(patchSnapshot.files[0].afterContent, /hello governed workspace/);
    assert.equal(patchConfirmation.payload.diffRef.diffId, patchSnapshot.diffId);
    await evidence.recordConfirmation(run.id, { proposalId: patchConfirmation.payload.confirmationId, decision: "confirmed", confirmedBy: "user:workspace-review" });
    const patchResult = await patchExecution;
    assert.equal(patchResult.status, "ok");
    assert.equal(patchResult.output.applied, true);
    assert.deepEqual(patchResult.output.changedFiles, ["notes.md"]);
    assert.match(readFileSync(join(workspaceRoot, "notes.md"), "utf8"), /hello governed workspace/);

    const invalidPatchResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.patch",
      toolCallId: "tool_call_workspace_invalid_patch_1",
      input: { patchText: "--- a/notes.md\n+++ b/notes.md\nthis is not a hunk" }
    }));
    assert.equal(invalidPatchResult.status, "error");
    assert.equal(invalidPatchResult.reason, "invalid_unified_diff");
    assert.match(invalidPatchResult.output.formatHint, /\*\*\* Begin Patch/);
    const invalidPatchCall = await repositories.toolCalls.get("tool_call_workspace_invalid_patch_1");
    assert.equal(invalidPatchCall.status, "failed");
    const invalidPatchEvents = (await repositories.traceEvents.list()).filter((event) => event.payload.toolCallId === "tool_call_workspace_invalid_patch_1");
    assert.equal(invalidPatchEvents.filter((event) => event.type === "tool.call.failed").length, 1);
    assert.equal(invalidPatchEvents.filter((event) => event.type === "tool.call.completed").length, 0);

    const rejectedPatchExecution = executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.patch",
      toolCallId: "tool_call_workspace_rejected_patch_1",
      input: { patchText: "*** Begin Patch\n*** Update File notes.md\n@@\n-hello governed workspace\n+this must not be written\n*** End Patch" }
    }));
    const rejectedPatchConfirmation = await waitForTrace(repositories, (event) => event.type === "confirmation.required" && event.payload.toolCallId === "tool_call_workspace_rejected_patch_1");
    await evidence.recordConfirmation(run.id, { proposalId: rejectedPatchConfirmation.payload.confirmationId, decision: "rejected", confirmedBy: "user:workspace-review" });
    const rejectedPatchResult = await rejectedPatchExecution;
    assert.equal(rejectedPatchResult.status, "deny");
    assert.match(readFileSync(join(workspaceRoot, "notes.md"), "utf8"), /hello governed workspace/);
    assert.doesNotMatch(readFileSync(join(workspaceRoot, "notes.md"), "utf8"), /must not be written/);

    const deniedPatchResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.patch",
      toolCallId: "tool_call_workspace_denied_patch_1",
      input: {
        patchText: "*** Begin Patch\n*** Update File: .env\n@@\n-TOKEN=secret\n+TOKEN=changed\n*** End Patch"
      }
    }));
    assert.equal(deniedPatchResult.status, "deny");
    assert.equal(deniedPatchResult.reason, "secret_path_denied");
    assert.equal(await repositories.workspaceDiffSnapshots.get("diff_tool_call_workspace_denied_patch_1"), undefined);

    const binaryPatchResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.patch",
      toolCallId: "tool_call_workspace_binary_patch_1",
      input: { patchText: "*** Begin Patch\n*** Update File: binary.dat\n@@\n-old\n+new\n*** End Patch" }
    }));
    assert.equal(binaryPatchResult.status, "deny");
    assert.equal(binaryPatchResult.reason, "workspace_patch_diff_unavailable");
    const binarySnapshot = await repositories.workspaceDiffSnapshots.get("diff_tool_call_workspace_binary_patch_1");
    assert.equal(binarySnapshot.contentAvailable, false);
    assert.equal(binarySnapshot.files[0].contentAvailability, "binary_unavailable");
    assert.equal("beforeContent" in binarySnapshot.files[0], false);
    assert.equal("afterContent" in binarySnapshot.files[0], false);

    const oversizedPatchResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.patch",
      toolCallId: "tool_call_workspace_oversized_patch_1",
      input: { patchText: "*** Begin Patch\n*** Update File: oversized.txt\n@@\n-old\n+new\n*** End Patch" }
    }));
    assert.equal(oversizedPatchResult.status, "deny");
    const oversizedSnapshot = await repositories.workspaceDiffSnapshots.get("diff_tool_call_workspace_oversized_patch_1");
    assert.equal(oversizedSnapshot.contentAvailable, false);
    assert.equal(oversizedSnapshot.files[0].contentAvailability, "oversized_unavailable");
    assert.equal(oversizedSnapshot.files[0].truncated, true);
    assert.equal("beforeContent" in oversizedSnapshot.files[0], false);

    const diffResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.diff",
      toolCallId: "tool_call_workspace_diff_1",
      input: {}
    }));
    assert.equal(diffResult.status, "ok");
    assert.deepEqual(diffResult.output.changedFiles, ["notes.md"]);
    assert.ok(diffResult.output.operations.some((operation) => operation.toolCallId === "tool_call_workspace_patch_1" && operation.operation === "patch"));
    assert.equal(diffResult.output.operations.some((operation) => operation.toolCallId === "tool_call_workspace_denied_patch_1"), false);

    const revertExecution = executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.revert",
      toolCallId: "tool_call_workspace_revert_1",
      input: {}
    }));
    const revertConfirmation = await waitForTrace(repositories, (event) => event.type === "confirmation.required" && event.payload.toolCallId === "tool_call_workspace_revert_1");
    assert.match(readFileSync(join(workspaceRoot, "notes.md"), "utf8"), /hello governed workspace/);
    const revertSnapshot = await repositories.workspaceDiffSnapshots.get("diff_tool_call_workspace_revert_1");
    assert.ok(revertSnapshot);
    assert.match(revertSnapshot.files[0].beforeContent, /hello governed workspace/);
    assert.match(revertSnapshot.files[0].afterContent, /hello workspace/);
    await evidence.recordConfirmation(run.id, { proposalId: revertConfirmation.payload.confirmationId, decision: "confirmed", confirmedBy: "user:workspace-review" });
    const revertResult = await revertExecution;
    assert.equal(revertResult.status, "ok");
    assert.deepEqual(revertResult.output.revertedFiles, ["notes.md"]);
    assert.match(readFileSync(join(workspaceRoot, "notes.md"), "utf8"), /hello workspace/);

    const operations = await repositories.workspaceFileOperations.list();
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_read_1" && operation.operation === "read" && operation.decision === "allow"));
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_secret_1" && operation.decision === "deny" && operation.reason === "secret_path_denied"));
    const artifactOperation = operations.find((operation) => operation.toolCallId === "tool_call_workspace_artifact_1" && operation.operation === "artifact" && operation.decision === "allow");
    assert.ok(artifactOperation);
    assert.equal(artifactOperation.artifactId, "artifact_tool_call_workspace_artifact_1");
    assert.equal(artifactOperation.artifactDisplayName, "Summary");
    assert.equal(artifactOperation.artifactKind, "document");
    assert.equal(artifactOperation.artifactMediaType, "text/markdown");
    assert.equal(artifactOperation.artifactSizeBytes, Buffer.byteLength("# Summary"));
    assert.equal(artifactOperation.artifactRevision, 1);
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_patch_1" && operation.operation === "patch" && operation.decision === "allow" && typeof operation.diffRef === "string"));
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_denied_patch_1" && operation.operation === "patch" && operation.decision === "deny"));
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_revert_1" && operation.operation === "revert" && operation.decision === "allow"));
    const boundaryRecord = await repositories.runPermissionBoundaries.get(runPermissionBoundary.boundaryId);
    assert.ok(boundaryRecord.sandboxRules.some((rule) => rule.profileRef === "product-api-no-sandbox"));
    assert.ok((await repositories.traceEvents.list()).some((event) => event.type === "run.permission_boundary_compiled" && Array.isArray(event.payload.sandboxRules)));
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test("RuntimeToolExecutor executes governed shell copy through Workspace Shell Policy", async () => {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "waggle-shell-tools-"));
  try {
    writeFileSync(join(workspaceRoot, "test_write.txt"), "123", "utf8");
    const shellManifest = {
      ...manifest,
      agents: manifest.agents.map((agent) => ({
        ...agent,
        policyOverlay: { ...agent.policyOverlay, allowedTools: [...agent.policyOverlay.allowedTools, "shell.exec"] }
      })),
      toolManifest: { ...manifest.toolManifest, allowedTools: [...manifest.toolManifest.allowedTools, "shell.exec"] },
      tools: [...manifest.tools, { name: "shell.exec", required: false, decision: "allow", reason: "execute commands governed by Workspace Shell Policy" }],
      policy: {
        ...manifest.policy,
        rules: [...manifest.policy.rules, { match: { tool: "shell.exec" }, decision: "allow", reason: "Workspace Shell Policy remains authoritative for each command" }],
        deniedTools: manifest.policy.deniedTools.filter((pattern) => pattern !== "shell.*")
      }
    };
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ workspaceRoot, packageManifest: shellManifest });

    assert.ok(runPermissionBoundary.allowedTools.includes("shell.exec"));
    assert.equal(runPermissionBoundary.deniedTools.some((pattern) => pattern === "shell.*"), false);

    const copyResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "shell.exec",
      toolCallId: "tool_call_shell_copy_1",
      input: { command: "cp test_write.txt copied.txt" }
    }));

    assert.equal(copyResult.status, "ok");
    assert.equal(copyResult.output.ok, true);
    assert.equal(copyResult.output.exitCode, 0);
    assert.equal(readFileSync(join(workspaceRoot, "copied.txt"), "utf8"), "123");
    const operations = await repositories.workspaceFileOperations.list();
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_shell_copy_1" && operation.operation === "shell" && operation.decision === "allow"));
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test("RuntimeToolExecutor allows safe echo command under Direct Mode shell ask policy", async () => {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "waggle-shell-echo-"));
  try {
    const shellManifest = {
      ...manifest,
      agents: manifest.agents.map((agent) => ({
        ...agent,
        policyOverlay: { ...agent.policyOverlay, allowedTools: [...agent.policyOverlay.allowedTools, "shell.exec"] }
      })),
      toolManifest: { ...manifest.toolManifest, allowedTools: [...manifest.toolManifest.allowedTools, "shell.exec"] },
      tools: [...manifest.tools, { name: "shell.exec", required: false, decision: "allow", reason: "execute commands governed by Workspace Shell Policy" }],
      policy: {
        ...manifest.policy,
        rules: [...manifest.policy.rules, { match: { tool: "shell.exec" }, decision: "allow", reason: "Workspace Shell Policy remains authoritative for each command" }],
        deniedTools: manifest.policy.deniedTools.filter((pattern) => pattern !== "shell.*")
      }
    };
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ workspaceRoot, packageManifest: shellManifest });

    const shellResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "shell.exec",
      toolCallId: "tool_call_shell_echo_1",
      input: { command: "echo WAGGLE_DESKTOP_SHELL_FIX_OK" }
    }));

    assert.equal(shellResult.status, "ok");
    assert.equal(shellResult.output.ok, true);
    assert.match(shellResult.output.stdout, /WAGGLE_DESKTOP_SHELL_FIX_OK/);
    const operations = await repositories.workspaceFileOperations.list();
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_shell_echo_1" && operation.operation === "shell" && operation.decision === "allow" && operation.reason === "shell_command_executed"));
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test("RuntimeToolExecutor publishes governed shell process failures canonically", async () => {
  const managedWorkspaceParent = mkdtempSync(join(tmpdir(), "waggle-shell-failures-"));
  try {
    const shellManifest = {
      ...manifest,
      agents: manifest.agents.map((agent) => ({ ...agent, policyOverlay: { ...agent.policyOverlay, allowedTools: [...agent.policyOverlay.allowedTools, "shell.exec"] } })),
      toolManifest: { ...manifest.toolManifest, allowedTools: [...manifest.toolManifest.allowedTools, "shell.exec"] },
      tools: [...manifest.tools, { name: "shell.exec", required: false, decision: "allow", reason: "governed shell" }],
      policy: { ...manifest.policy, rules: [...manifest.policy.rules, { match: { tool: "shell.exec" }, decision: "allow", reason: "workspace policy" }], deniedTools: manifest.policy.deniedTools.filter((pattern) => pattern !== "shell.*") }
    };
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ managedWorkspaceParent, packageManifest: shellManifest });
    const evidence = new RunEvidenceRepositoryService(repositories);
    const executeShell = async (toolCallId, input) => await executor.execute(createRuntimeToolCallInput({ run, runPermissionBoundary, toolName: "shell.exec", toolCallId, input }));

    const missing = await executeShell("tool_call_shell_missing_1", { command: "waggle-command-that-does-not-exist" });
    assert.equal(missing.status, "error");
    assert.equal(missing.reason, "shell_spawn_failed");
    assert.equal(missing.output.ok, false);
    assert.equal(missing.output.exitCode, null);
    assert.equal(missing.output.error, "shell_spawn_failed");
    assert.equal(missing.output.systemCode, "ENOENT");
    assert.match(missing.output.reason, /ENOENT/u);
    assert.ok(missing.output.reason.length < 128);

    const nonzero = await executeShell("tool_call_shell_nonzero_1", { command: "node -e \"process.stdout.write('kept-out'),process.stderr.write('kept-err'),process.exit(1)\"" });
    assert.equal(nonzero.status, "error");
    assert.equal(nonzero.reason, "shell_command_nonzero_exit");
    assert.equal(nonzero.output.exitCode, 1);
    assert.match(nonzero.output.stdout, /kept-out/u);
    assert.match(nonzero.output.stderr, /kept-err/u);

    const stderrSuccess = await executeShell("tool_call_shell_stderr_success_1", { command: "node -e \"process.stderr.write('warning-only')\"" });
    assert.equal(stderrSuccess.status, "ok");
    assert.equal(stderrSuccess.output.exitCode, 0);
    assert.match(stderrSuccess.output.stderr, /warning-only/u);

    const largeOutput = await executeShell("tool_call_shell_large_output_1", { command: "node -e \"process.stdout.write('x'.repeat(100000))\"" });
    assert.equal(largeOutput.status, "ok");
    assert.equal(largeOutput.output.exitCode, 0);
    assert.equal(largeOutput.output.truncated, true);
    assert.ok(largeOutput.output.stdout.length < 100000);

    const timedOut = await executeShell("tool_call_shell_timeout_1", { command: "node -e \"setTimeout(function(){},10000)\"", timeoutMs: 10 });
    assert.equal(timedOut.status, "error");
    assert.equal(timedOut.reason, "shell_command_timed_out");
    assert.equal(timedOut.output.timedOut, true);

    const invalidCwd = await executeShell("tool_call_shell_invalid_cwd_1", { command: "echo unreachable", cwd: "missing-directory" });
    assert.equal(invalidCwd.status, "error");
    assert.equal(invalidCwd.reason, "shell_invalid_cwd");
    assert.equal(invalidCwd.output.exitCode, null);

    for (const toolCallId of ["tool_call_shell_missing_1", "tool_call_shell_nonzero_1", "tool_call_shell_timeout_1", "tool_call_shell_invalid_cwd_1"]) {
      assert.equal((await repositories.toolCalls.get(toolCallId)).status, "failed");
      const events = await repositories.traceEvents.list();
      assert.equal(events.filter((event) => event.type === "tool.call.failed" && event.payload.toolCallId === toolCallId).length, 1);
      assert.equal(events.filter((event) => event.type === "tool.call.completed" && event.payload.toolCallId === toolCallId).length, 0);
    }
    assert.equal((await repositories.toolCalls.get("tool_call_shell_stderr_success_1")).status, "executed");
    assert.equal((await repositories.toolCalls.get("tool_call_shell_large_output_1")).status, "executed");

    const publicCalls = await evidence.listPublicToolCalls(run.id);
    const missingPublic = publicCalls.find((toolCall) => toolCall.id === "tool_call_shell_missing_1");
    assert.equal(missingPublic.status, "failed");
    assert.equal(missingPublic.publicView.status, "failed");
    assert.equal(missingPublic.publicView.outputPreview.kind, "terminal");
    assert.equal(missingPublic.publicView.outputPreview.exitCode, undefined);
    const publicEvents = await evidence.listProductRunEvents(run.id);
    assert.equal(publicEvents.find((event) => event.type === "tool.call.failed" && event.payload.toolCallId === "tool_call_shell_missing_1").payload.publicView.status, "failed");
    const largePublic = publicCalls.find((toolCall) => toolCall.id === "tool_call_shell_large_output_1");
    assert.equal(largePublic.publicView.status, "succeeded");
    assert.equal(largePublic.publicView.outputPreview.truncated, true);
    assert.ok(Buffer.byteLength(largePublic.publicView.outputPreview.stdoutPreview, "utf8") <= 4096);
    assert.ok(JSON.stringify(largePublic.publicView.outputPreview).length < 5000);
  } finally {
    rmSync(managedWorkspaceParent, { recursive: true, force: true });
  }
});

test("RuntimeToolExecutor classifies non-executable and signaled processes as failed shell calls", { skip: process.platform === "win32" }, async () => {
  const managedWorkspaceParent = mkdtempSync(join(tmpdir(), "waggle-shell-signal-"));
  const originalPath = process.env.PATH;
  try {
    const nonExecutableName = "waggle-non-executable-command";
    const nonExecutablePath = join(managedWorkspaceParent, nonExecutableName);
    writeFileSync(nonExecutablePath, "#!/bin/sh\nexit 0\n", "utf8");
    chmodSync(nonExecutablePath, 0o644);
    process.env.PATH = `${managedWorkspaceParent}${delimiter}${originalPath ?? ""}`;
    const shellManifest = {
      ...manifest,
      agents: manifest.agents.map((agent) => ({ ...agent, policyOverlay: { ...agent.policyOverlay, allowedTools: [...agent.policyOverlay.allowedTools, "shell.exec"] } })),
      toolManifest: { ...manifest.toolManifest, allowedTools: [...manifest.toolManifest.allowedTools, "shell.exec"] },
      tools: [...manifest.tools, { name: "shell.exec", required: false, decision: "allow", reason: "governed shell" }],
      policy: { ...manifest.policy, rules: [...manifest.policy.rules, { match: { tool: "shell.exec" }, decision: "allow", reason: "workspace policy" }], deniedTools: manifest.policy.deniedTools.filter((pattern) => pattern !== "shell.*") }
    };
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ managedWorkspaceParent, packageManifest: shellManifest });
    const nonExecutable = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "shell.exec",
      toolCallId: "tool_call_shell_eacces_1",
      input: { command: nonExecutableName }
    }));
    assert.equal(nonExecutable.status, "error");
    assert.equal(nonExecutable.reason, "shell_spawn_failed");
    assert.equal(nonExecutable.output.systemCode, "EACCES");

    const result = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "shell.exec",
      toolCallId: "tool_call_shell_signal_1",
      input: { command: "node -e \"process.kill(process.pid,'SIGTERM')\"" }
    }));

    assert.equal(result.status, "error");
    assert.equal(result.reason, "shell_command_signaled");
    assert.equal(result.output.signal, "SIGTERM");
    assert.equal((await repositories.toolCalls.get("tool_call_shell_eacces_1")).status, "failed");
    assert.equal((await repositories.toolCalls.get("tool_call_shell_signal_1")).status, "failed");
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    rmSync(managedWorkspaceParent, { recursive: true, force: true });
  }
});

test("RuntimeToolExecutor persists and resumes shell confirmation exactly once", async () => {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "waggle-shell-confirmation-"));
  try {
    const shellManifest = {
      ...manifest,
      agents: manifest.agents.map((agent) => ({
        ...agent,
        policyOverlay: { ...agent.policyOverlay, allowedTools: [...agent.policyOverlay.allowedTools, "shell.exec"] }
      })),
      toolManifest: { ...manifest.toolManifest, allowedTools: [...manifest.toolManifest.allowedTools, "shell.exec"] },
      tools: [...manifest.tools, { name: "shell.exec", required: false, decision: "allow", reason: "execute commands governed by Workspace Shell Policy" }],
      policy: {
        ...manifest.policy,
        rules: [...manifest.policy.rules, { match: { tool: "shell.exec" }, decision: "allow", reason: "Workspace Shell Policy remains authoritative for each command" }],
        deniedTools: manifest.policy.deniedTools.filter((pattern) => pattern !== "shell.*")
      }
    };
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ workspaceRoot, packageManifest: shellManifest });
    const evidence = new RunEvidenceRepositoryService(repositories);
    const input = createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "shell.exec",
      toolCallId: "tool_call_shell_confirm_1",
      input: { command: "node --version" }
    });

    const execution = executor.execute(input);
    const required = await waitForTrace(repositories, (event) => event.type === "confirmation.required" && event.payload.toolCallId === input.toolCallId);
    assert.equal((await repositories.agentRuns.get(run.id)).status, "waiting_for_confirmation");
    assert.equal((await repositories.toolCalls.get(input.toolCallId)).status, "allowed");
    assert.equal(required.payload.kind, "shell_command");
    assert.equal(required.payload.commandPreview, "node --version");

    await evidence.recordConfirmation(run.id, {
      proposalId: required.payload.confirmationId,
      decision: "confirmed",
      confirmedBy: "user:desktop"
    });
    const result = await execution;

    assert.equal(result.status, "ok");
    assert.equal(result.output.ok, true);
    assert.equal(result.output.exitCode, 0);
    assert.match(result.output.stdout, /^v\d+/u);
    assert.equal((await repositories.agentRuns.get(run.id)).status, "running");
    assert.equal((await repositories.toolCalls.get(input.toolCallId)).status, "executed");
    const events = await repositories.traceEvents.list();
    assert.equal(events.filter((event) => event.type === "tool.call.started" && event.payload.toolCallId === input.toolCallId).length, 1);
    assert.equal(events.filter((event) => event.type === "tool.call.completed" && event.payload.toolCallId === input.toolCallId).length, 1);
    assert.equal(events.filter((event) => event.type === "confirmation.required" && event.payload.toolCallId === input.toolCallId).length, 1);
    const operations = (await repositories.workspaceFileOperations.list()).filter((operation) => operation.toolCallId === input.toolCallId);
    assert.equal(operations.filter((operation) => operation.decision === "ask").length, 1);
    assert.equal(operations.filter((operation) => operation.decision === "allow").length, 1);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test("RuntimeToolExecutor denial resumes without executing the shell command", async () => {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "waggle-shell-denial-"));
  try {
    const shellManifest = {
      ...manifest,
      agents: manifest.agents.map((agent) => ({ ...agent, policyOverlay: { ...agent.policyOverlay, allowedTools: [...agent.policyOverlay.allowedTools, "shell.exec"] } })),
      toolManifest: { ...manifest.toolManifest, allowedTools: [...manifest.toolManifest.allowedTools, "shell.exec"] },
      tools: [...manifest.tools, { name: "shell.exec", required: false, decision: "allow", reason: "governed shell" }],
      policy: { ...manifest.policy, rules: [...manifest.policy.rules, { match: { tool: "shell.exec" }, decision: "allow", reason: "workspace policy" }], deniedTools: manifest.policy.deniedTools.filter((pattern) => pattern !== "shell.*") }
    };
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ workspaceRoot, packageManifest: shellManifest });
    const evidence = new RunEvidenceRepositoryService(repositories);
    const input = createRuntimeToolCallInput({ run, runPermissionBoundary, toolName: "shell.exec", toolCallId: "tool_call_shell_deny_1", input: { command: "node --version" } });
    const execution = executor.execute(input);
    const required = await waitForTrace(repositories, (event) => event.type === "confirmation.required" && event.payload.toolCallId === input.toolCallId);
    await evidence.recordConfirmation(run.id, { proposalId: required.payload.confirmationId, decision: "rejected", confirmedBy: "user:desktop" });
    const result = await execution;

    assert.equal(result.status, "deny");
    assert.equal(result.output.denied, true);
    assert.equal((await repositories.toolCalls.get(input.toolCallId)).status, "denied");
    const events = await repositories.traceEvents.list();
    assert.equal(events.filter((event) => event.type === "tool.call.completed" && event.payload.toolCallId === input.toolCallId).length, 0);
    assert.equal(events.filter((event) => event.type === "tool.call.denied" && event.payload.toolCallId === input.toolCallId).length, 1);
    const operations = (await repositories.workspaceFileOperations.list()).filter((operation) => operation.toolCallId === input.toolCallId);
    assert.equal(operations.filter((operation) => operation.decision === "allow").length, 0);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test("RuntimeToolExecutor heals managed workspace layout before shell execution", async () => {
  const managedWorkspaceParent = mkdtempSync(join(tmpdir(), "waggle-managed-shell-"));
  try {
    const shellManifest = {
      ...manifest,
      agents: manifest.agents.map((agent) => ({
        ...agent,
        policyOverlay: { ...agent.policyOverlay, allowedTools: [...agent.policyOverlay.allowedTools, "shell.exec"] }
      })),
      toolManifest: { ...manifest.toolManifest, allowedTools: [...manifest.toolManifest.allowedTools, "shell.exec"] },
      tools: [...manifest.tools, { name: "shell.exec", required: false, decision: "allow", reason: "execute commands governed by Workspace Shell Policy" }],
      policy: {
        ...manifest.policy,
        rules: [...manifest.policy.rules, { match: { tool: "shell.exec" }, decision: "allow", reason: "Workspace Shell Policy remains authoritative for each command" }],
        deniedTools: manifest.policy.deniedTools.filter((pattern) => pattern !== "shell.*")
      }
    };
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({
      managedWorkspaceParent,
      staleWorkspaceLayout: true,
      packageManifest: shellManifest
    });
    const workspace = await repositories.workspaces.get(run.workspaceId);
    assert.ok(workspace.canonicalRoot);
    assert.match(workspace.rootPath, /waggle-managed-shell-.*[/\\]projects[/\\]prj_tool_executor_1[/\\]root/u);

    const shellResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "shell.exec",
      toolCallId: "tool_call_managed_shell_1",
      input: { command: "node -e \"console.log('managed-shell')\"" }
    }));

    assert.equal(shellResult.status, "ok");
    assert.equal(shellResult.output.ok, true);
    assert.match(shellResult.output.stdout, /managed-shell/);
    const operations = await repositories.workspaceFileOperations.list();
    assert.equal(operations.some((operation) => operation.reason === "workspace_shell_requires_local_filesystem"), false);
  } finally {
    rmSync(managedWorkspaceParent, { recursive: true, force: true });
  }
});

test("HttpProductToolProviderClient calls Product Tool Provider with controlled envelope", async () => {
  const calls = [];
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", output: { matches: [{ id: "match_1" }], secretToken: "token=provider-secret" } }),
        text: async () => "ok"
      };
    }
  });
  const { executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_http_provider_1",
    input: { query: "network" }
  }));

  assert.equal(result.status, "ok");
  assert.deepEqual(result.output.matches, [{ id: "match_1" }]);
  assert.equal(result.output.secretToken, "[redacted]");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://provider.test/internal/agent-tools/sample.read");
  assert.equal(calls[0].init.headers.authorization, "Bearer provider-token");
  assert.equal(calls[0].init.headers["x-waggle-tool-name"], "sample.read");
  assert.equal(calls[0].body.kind, "waggle.product_tool_call");
  assert.equal(calls[0].body.productId, productIntegrationManifest.productId);
  assert.equal(calls[0].body.toolName, "sample.read");
  assert.deepEqual(calls[0].body.input, { query: "network" });
});

test("HttpProductToolProviderClient signs HMAC provider requests", async () => {
  const calls = [];
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "hmac",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    hmacSecret: "provider-hmac-secret",
    fetch: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", output: { matches: [] } }),
        text: async () => "ok"
      };
    }
  });
  const { executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_hmac_provider_1",
    input: { query: "signed" }
  }));

  assert.equal(result.status, "ok");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.authorization, undefined);
  assert.equal(calls[0].init.headers["x-waggle-signature"], `sha256=${createHmac("sha256", "provider-hmac-secret").update(calls[0].init.body).digest("hex")}`);
});

test("HttpProductToolProviderClient retries retry-safe provider failures with backoff", async () => {
  const calls = [];
  const delays = [];
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 2, backoffMs: 5 }
      }
    },
    serviceToken: "provider-token",
    retryDelay: async (milliseconds) => {
      delays.push(milliseconds);
    },
    fetch: async () => {
      calls.push("attempt");
      if (calls.length === 1) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: "temporary" }),
          text: async () => "temporary"
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", output: { matches: [{ id: "after_retry" }] } }),
        text: async () => "ok"
      };
    }
  });
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });
  const readTool = await repositories.toolDefinitions.get("sample.read");
  await repositories.toolDefinitions.upsert({ ...readTool, retryPolicy: { maxAttempts: 2 } });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_retry_provider_1",
    input: { query: "retry" }
  }));

  assert.equal(result.status, "ok");
  assert.deepEqual(result.output.matches, [{ id: "after_retry" }]);
  assert.equal(calls.length, 2);
  assert.deepEqual(delays, [5]);
  const events = await repositories.traceEvents.list();
  assert.equal(events.filter((event) => event.type === "tool.call.started" && event.payload.toolCallId === "tool_call_retry_provider_1").length, 1);
  assert.equal(events.filter((event) => event.type === "tool.call.completed" && event.payload.toolCallId === "tool_call_retry_provider_1").length, 1);
  assert.equal(events.filter((event) => event.type === "tool.call.failed" && event.payload.toolCallId === "tool_call_retry_provider_1").length, 0);
  assert.equal((await repositories.workspaceFileOperations.list()).length, 0);
});

test("HttpProductToolProviderClient rejects absolute provider endpoints", async () => {
  let providerCalled = false;
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async () => {
      providerCalled = true;
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", output: { matches: [] } }),
        text: async () => "ok"
      };
    }
  });
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });
  const readTool = await repositories.toolDefinitions.get("sample.read");
  await repositories.toolDefinitions.upsert({ ...readTool, endpoint: "http:evil.example/steal" });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_absolute_endpoint_1",
    input: { query: "blocked" }
  }));

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_absolute_endpoint_forbidden");
  assert.equal(providerCalled, false);
});

test("HttpProductToolProviderClient stops retries when runtime aborts during backoff", async () => {
  const calls = [];
  const abortController = new AbortController();
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 2, backoffMs: 5 }
      }
    },
    serviceToken: "provider-token",
    retryDelay: async () => {
      abortController.abort(new Error("cancelled_between_attempts"));
    },
    fetch: async () => {
      calls.push("attempt");
      return {
        ok: false,
        status: 503,
        json: async () => ({ error: "temporary" }),
        text: async () => "temporary"
      };
    }
  });
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });
  const readTool = await repositories.toolDefinitions.get("sample.read");
  await repositories.toolDefinitions.upsert({ ...readTool, retryPolicy: { maxAttempts: 2 } });

  const result = await executor.execute({
    ...createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "sample.read",
      toolCallId: "tool_call_abort_backoff_1",
      input: { query: "retry-abort" }
    }),
    signal: abortController.signal
  });

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_aborted");
  assert.equal(calls.length, 1);
});

test("HttpProductToolProviderClient propagates runtime aborts", async () => {
  const abortController = new AbortController();
  abortController.abort(new Error("caller_cancelled"));
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async (_url, init) => {
      assert.equal(init.signal.aborted, true);
      throw new Error("fetch should be normalized as abort");
    }
  });
  const { executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute({
    ...createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "sample.read",
      toolCallId: "tool_call_abort_provider_1",
      input: { query: "abort" }
    }),
    signal: abortController.signal
  });

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_aborted");
});

test("HttpProductToolProviderClient fails closed on non-ok provider tool results", async () => {
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: "deny", reason: "provider-denied" }),
      text: async () => "deny"
    })
  });
  const { executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_non_ok_provider_1",
    input: { query: "non-ok" }
  }));

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_non_ok_result");
});

test("RuntimeToolExecutor sanitizes Product Tool Provider failures", async () => {
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: "provider secret token=must-not-leak" }),
      text: async () => "provider secret token=must-not-leak"
    })
  });
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_http_provider_failure_1",
    input: { query: "network" }
  }));

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_http_error");
  assert.equal((await repositories.toolCalls.get("tool_call_http_provider_failure_1")).status, "failed");
  assert.equal((await repositories.auditRecords.list()).some((record) => JSON.stringify(record).includes("must-not-leak")), false);
});

test("RuntimeToolExecutor denies tools outside ProductIntegration namespaces before provider execution", async () => {
  let providerCalled = false;
  const productToolProvider = {
    call: async () => {
      providerCalled = true;
      return { output: { matches: [] } };
    }
  };
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({
    productToolProvider,
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        allowedToolNamespaces: ["other."]
      }
    }
  });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_namespace_denied_1",
    input: { query: "blocked" }
  }));

  assert.equal(result.status, "deny");
  assert.equal(result.reason, "tool_outside_product_integration_namespace");
  assert.equal(providerCalled, false);
  assert.equal((await repositories.toolCalls.get("tool_call_namespace_denied_1")).status, "denied");
});

test("RuntimeToolExecutor rejects spoofed runtime scope before provider execution", async () => {
  let providerCalled = false;
  const productToolProvider = {
    call: async () => {
      providerCalled = true;
      return { output: { matches: [] } };
    }
  };
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute({
    ...createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "sample.read",
      toolCallId: "tool_call_spoofed_scope_1",
      input: { query: "spoof" }
    }),
    sessionId: "session_spoofed",
    workspaceId: "workspace_spoofed",
    actorUserId: "user_spoofed",
    runPermissionBoundary: { ...runPermissionBoundary, productId: "spoofed-product" }
  });

  assert.equal(result.status, "deny");
  assert.equal(result.reason, "runtime_tool_call_scope_mismatch");
  assert.equal(providerCalled, false);
  const decision = await repositories.permissionDecisions.get("permission_decision_tool_call_spoofed_scope_1");
  assert.ok(decision.details.mismatches.includes("input.sessionId"));
  assert.ok(decision.details.mismatches.includes("runPermissionBoundary.productId"));
});

test("RuntimeToolExecutor denies protected or schema-invalid tool calls fail closed", async () => {
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture();

  const denied = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "fs.read",
    toolCallId: "tool_call_denied_1",
    input: { path: "secret.txt" }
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
  assert.deepEqual(invalid.failure, {
    category: "schema_input",
    code: "tool_input_schema_invalid",
    reason: "The tool input must be revised.",
    recoveryAction: "revise_input",
    retryable: false,
    inputFingerprint: invalid.failure.inputFingerprint
  });
  assert.deepEqual((await repositories.permissionDecisions.get("permission_decision_tool_call_invalid_schema_1")).details.schemaErrors, ["input.query is required"]);
  const lifecycleEvents = await repositories.traceEvents.list();
  for (const toolCallId of ["tool_call_denied_1", "tool_call_invalid_schema_1"]) {
    assert.equal(lifecycleEvents.filter((event) => event.type === "tool.call.started" && event.payload.toolCallId === toolCallId).length, 1);
    assert.equal(lifecycleEvents.filter((event) => event.type === "tool.call.denied" && event.payload.toolCallId === toolCallId).length, 1);
  }
});

test("RuntimeToolExecutor returns ask without provider execution when boundary requires confirmation", async () => {
  const providerTokenEnv = "WAGGLE_TEST_CONFIRMATION_CALLBACK_TOKEN";
  const previousProviderToken = process.env[providerTokenEnv];
  process.env[providerTokenEnv] = "confirmation-callback-token";
  const callbackEvents = [];
  const providerServer = createServer((request, response) => {
    if (request.method !== "POST" || request.url !== "/waggle-provider/v1/callbacks/deliver" || request.headers.authorization !== "Bearer confirmation-callback-token") {
      response.writeHead(401, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    let body = "";
    request.on("data", (chunk) => { body += String(chunk); });
    request.on("end", () => {
      const envelope = JSON.parse(body);
      callbackEvents.push(envelope.payload.eventType);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ requestId: envelope.requestId, status: "ok", output: { accepted: true }, producedAt: "2026-05-31T00:00:00.000Z" }));
    });
  });
  await new Promise((resolve) => providerServer.listen(0, "127.0.0.1", resolve));
  const providerPort = providerServer.address().port;
  const askManifest = {
    ...manifest,
    tools: manifest.tools.map((tool) => tool.name === "sample.propose" ? { ...tool, decision: "ask" } : tool)
  };
  try {
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ packageManifest: askManifest, productIntegration: { ...productIntegrationManifest, callback: { protocol: "none", auth: "none" } } });
  await repositories.providerInstallations.upsert({ id: "pinst_confirmation_callback_1", providerId: "provider-test", providerVersion: "0.1.0", externalSystemId: "provider-test-confirmation", status: "active", authRef: `env://${providerTokenEnv}`, transport: { protocol: "http", baseUrl: `http://127.0.0.1:${providerPort}`, callbacksDeliverPath: "/waggle-provider/v1/callbacks/deliver", auth: { mode: "service_token", credentialScope: "provider_transport_only" } }, health: { status: "healthy" }, createdAt: "2026-05-31T00:00:00.000Z", updatedAt: "2026-05-31T00:00:00.000Z" });
  await repositories.runProviderSurfaces.upsert({ id: "rps_confirmation_callback_1", runId: run.id, projectId: run.projectId ?? "project_unknown", sessionId: run.sessionId, agentPackageId: run.packageRef.id, actorRef: run.actorUserId, providerInstallations: [{ installationId: "pinst_confirmation_callback_1", providerId: "provider-test", providerVersion: "0.1.0", healthAtResolution: "healthy" }], tools: [], contexts: [], callbacks: [], confirmations: [{ bridgeName: "provider-test.confirmation", providerId: "provider-test", providerInstallationId: "pinst_confirmation_callback_1", proposalTypes: ["business_effect"], supportedDecisions: ["approve", "reject", "revise_via_chat", "expire"], schemaHash: "sha256:confirmation", confirmationOwner: "product" }], policyHash: "sha256:policy", providerSchemaHash: "sha256:provider", resolvedAt: "2026-05-31T00:00:00.000Z", expiresAt: "2026-05-31T00:10:00.000Z", explain: [] });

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
  assert.deepEqual((await repositories.outboxEvents.list()).map((event) => event.eventType).sort(), ["business_effect.proposed", "confirmation.required"]);
  assert.deepEqual((await repositories.callbackDeliveries.list()).map((delivery) => delivery.callbackUrl).sort(), [`provider://pinst_confirmation_callback_1/callbacks.deliver`, `provider://pinst_confirmation_callback_1/callbacks.deliver`]);
  const deliveryService = new CallbackDeliveryService(repositories, { now: () => "2026-05-31T00:00:01.000Z" });
  assert.equal((await deliveryService.deliverNext()).status, "delivered");
  assert.equal((await deliveryService.deliverNext()).status, "delivered");
  assert.deepEqual(callbackEvents.sort(), ["business_effect.proposed", "confirmation.required"]);
  } finally {
    if (previousProviderToken === undefined) delete process.env[providerTokenEnv];
    else process.env[providerTokenEnv] = previousProviderToken;
    await new Promise((resolve) => providerServer.close(resolve));
  }
});

test("RuntimeToolExecutor stops repeated identical failures before another side effect", async () => {
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture();
  const results = [];
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    results.push(await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "fs.read",
      toolCallId: `tool_call_loop_guard_${attempt}`,
      input: { path: "same-protected-path.txt" }
    })));
  }
  assert.deepEqual(results.slice(0, 3).map((result) => result.failure.code), ["protected_tool_family", "protected_tool_family", "protected_tool_family"]);
  assert.equal(results[3].reason, "tool_loop_guard_triggered");
  assert.deepEqual(results[3].failure, {
    category: "internal",
    code: "tool_loop_guard_triggered",
    reason: "The tool call could not be completed safely.",
    recoveryAction: "stop",
    retryable: false,
    inputFingerprint: results[0].failure.inputFingerprint
  });
  const publicEvents = await new RunEvidenceRepositoryService(repositories).listProductRunEvents(run.id);
  const terminal = publicEvents.find((event) => event.payload.toolCallId === "tool_call_loop_guard_4" && event.type === "tool.call.denied");
  assert.equal(terminal.payload.failure.code, "tool_loop_guard_triggered");
  assert.equal(terminal.payload.publicView.failure.inputFingerprint, results[0].failure.inputFingerprint);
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
  const lifecycleEvents = await repositories.traceEvents.list();
  for (const [toolCallId, terminalType] of [["tool_call_idem_1", "tool.call.completed"], ["tool_call_idem_2", "tool.call.completed"], ["tool_call_idem_3", "tool.call.denied"]]) {
    assert.equal(lifecycleEvents.filter((event) => event.type === "tool.call.started" && event.payload.toolCallId === toolCallId).length, 1);
    assert.equal(lifecycleEvents.filter((event) => event.type === terminalType && event.payload.toolCallId === toolCallId).length, 1);
  }
});
