import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";
import { createControlPlaneServices } from "../apps/control-plane/dist/services.js";
import { LocalRunExecutionService } from "../packages/core/dist/index.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const samplePackageManifest = readJson("../examples/sample-agent-package/agent.package.json");
const localFauxModel = { providerId: "local_faux", model: "local-deterministic-runtime" };
const bigModelSelection = { providerId: "zai", model: "glm-5.2", baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4", credentialRef: { kind: "env", ref: "ZAI_API_KEY" }, thinkingLevel: "medium" };

function createPackageManifest(packageId, version) {
  return {
    ...samplePackageManifest,
    packageId,
    id: packageId,
    displayName: `Package ${packageId}`,
    version
  };
}

const complexToolRuntimeAdapter = {
  id: "complex-tool-runtime",
  kind: "mock",
  async execute(input) {
    await input.eventSink.emit({ runId: input.runId, type: "message.delta", actor: "runtime", payload: { role: "assistant", content: "Step 1: reading the onboarding checklist with sample.read." } });
    const tool = input.allowedTools.find((candidate) => candidate.name === "sample.read");
    if (tool === undefined) {
      return { runId: input.runId, status: "failed", error: "sample.read tool is unavailable" };
    }
    const toolResult = await input.toolExecutor.execute({
      runId: input.runId,
      sessionId: input.sessionId,
      packageId: input.packageId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      toolName: "sample.read",
      toolVersion: tool.version ?? "unversioned",
      toolCallId: `tool_call_${input.runId}_complex_checklist`,
      input: { query: "complex onboarding checklist", limit: 1 },
      runPermissionBoundary: input.runPermissionBoundary
    });
    if (toolResult.status !== "ok") {
      return { runId: input.runId, status: "failed", error: toolResult.reason ?? toolResult.llmSummary };
    }
    const finalText = "COMPLEX_TOOL_SMOKE_OK: read complex onboarding checklist; summary=environment access and first task are ready; next=send the setup confirmation to the project owner.";
    await input.eventSink.emit({ runId: input.runId, type: "message.completed", actor: "runtime", payload: { role: "assistant", content: finalText, toolOutput: toolResult.output } });
    return {
      runId: input.runId,
      status: "completed",
      finalText,
      usage: { inputTokens: input.prompt.length, outputTokens: finalText.length, totalTokens: input.prompt.length + finalText.length }
    };
  },
  async health() {
    return { id: "complex-tool-runtime", healthy: true, metadata: { deterministic: true } };
  }
};

const complexChecklistToolProvider = {
  async call(input) {
    assert.equal(input.toolDefinition.name, "sample.read");
    return {
      output: {
        query: input.input.query,
        matches: [
          {
            title: "Complex onboarding checklist",
            summary: "Environment access and first task are ready.",
            nextAction: "Send the setup confirmation to the project owner."
          }
        ]
      }
    };
  }
};

const shellConfirmationRuntimeAdapter = {
  id: "shell-confirmation-runtime",
  kind: "mock",
  async execute(input) {
    const tool = input.allowedTools.find((candidate) => candidate.name === "shell.exec");
    if (tool === undefined) return { runId: input.runId, status: "failed", error: "shell.exec tool is unavailable" };
    const toolResult = await input.toolExecutor.execute({
      runId: input.runId,
      sessionId: input.sessionId,
      packageId: input.packageId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      toolName: "shell.exec",
      toolVersion: tool.version ?? "unversioned",
      toolCallId: `tool_call_${input.runId}_shell_confirmation`,
      input: { command: "node --version" },
      runPermissionBoundary: input.runPermissionBoundary,
      signal: input.abortSignal
    });
    if (toolResult.status !== "ok") return { runId: input.runId, status: "failed", error: toolResult.reason ?? toolResult.llmSummary };
    const output = toolResult.output;
    const finalText = `SHELL_CONFIRMATION_RESUME_OK stdout=${String(output.stdout).trim()} exitCode=${output.exitCode}`;
    await input.eventSink.emit({ runId: input.runId, type: "message.completed", actor: "runtime", payload: { role: "assistant", content: finalText } });
    return { runId: input.runId, status: "completed", finalText, usage: { inputTokens: input.prompt.length, outputTokens: finalText.length, totalTokens: input.prompt.length + finalText.length } };
  },
  async health() {
    return { id: "shell-confirmation-runtime", healthy: true, metadata: { deterministic: true } };
  }
};

const workspacePatchConfirmationRuntimeAdapter = {
  id: "workspace-patch-confirmation-runtime",
  kind: "mock",
  async execute(input) {
    const deniedCase = input.prompt.includes("DENY_CASE");
    const before = deniedCase ? "reviewed content" : "original content";
    const after = deniedCase ? "must not be written" : "reviewed content";
    const toolResult = await input.toolExecutor.execute({
      runId: input.runId,
      sessionId: input.sessionId,
      packageId: input.packageId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      toolName: "workspace.patch",
      toolVersion: "0.1.0",
      toolCallId: `tool_call_${input.runId}_workspace_patch`,
      input: { patchText: `*** Begin Patch\n*** Update File: README.md\n@@\n-${before}\n+${after}\n*** End Patch` },
      runPermissionBoundary: input.runPermissionBoundary,
      signal: input.abortSignal
    });
    const finalText = toolResult.status === "ok" ? `WORKSPACE_PATCH_REVIEW_OK ${JSON.stringify(toolResult.output)}` : `WORKSPACE_PATCH_NOT_APPLIED ${toolResult.reason ?? toolResult.status}`;
    await input.eventSink.emit({ runId: input.runId, type: "message.completed", actor: "runtime", payload: { role: "assistant", content: finalText } });
    return { runId: input.runId, status: "completed", finalText, usage: { inputTokens: input.prompt.length, outputTokens: finalText.length, totalTokens: input.prompt.length + finalText.length } };
  },
  async health() {
    return { id: "workspace-patch-confirmation-runtime", healthy: true, metadata: { deterministic: true } };
  }
};

async function waitForPendingConfirmation(app, runId) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/confirmations` });
    const pending = response.json().confirmations.find((confirmation) => confirmation.status === "pending");
    if (pending !== undefined) return pending;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for pending confirmation for ${runId}`);
}

const prdProviderSurfaceRuntimeAdapter = {
  id: "prd-provider-surface-runtime",
  kind: "mock",
  async execute(input) {
    const allowed = await input.toolExecutor.execute({
      runId: input.runId,
      sessionId: input.sessionId,
      packageId: input.packageId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      toolName: "prd.task.search",
      toolVersion: "0.1.0",
      toolCallId: `tool_call_${input.runId}_task_search`,
      input: { query: "meeting notes" },
      runPermissionBoundary: input.runPermissionBoundary
    });
    const denied = await input.toolExecutor.execute({
      runId: input.runId,
      sessionId: input.sessionId,
      packageId: input.packageId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      toolName: "prd.decision.analyze",
      toolVersion: "0.1.0",
      toolCallId: `tool_call_${input.runId}_decision_leak_attempt`,
      input: { topic: "cross-package capability leak" },
      runPermissionBoundary: input.runPermissionBoundary
    });
    if (allowed.status !== "ok") return { runId: input.runId, status: "failed", error: `expected prd.task.search to execute, got ${allowed.status}:${allowed.reason ?? "unknown"}` };
    if (denied.status !== "deny") return { runId: input.runId, status: "failed", error: `expected prd.decision.analyze to be denied, got ${denied.status}` };
    const finalText = `PRD_PROVIDER_SURFACE_ISOLATION_OK: allowed=prd.task.search denied=prd.decision.analyze reason=${denied.reason}`;
    await input.eventSink.emit({ runId: input.runId, type: "message.completed", actor: "runtime", payload: { role: "assistant", content: finalText } });
    return { runId: input.runId, status: "completed", finalText, usage: { inputTokens: input.prompt.length, outputTokens: finalText.length, totalTokens: input.prompt.length + finalText.length } };
  },
  async health() {
    return { id: "prd-provider-surface-runtime", healthy: true, metadata: { deterministic: true } };
  }
};

test("Control Plane starts as Fastify app with SQLite local storage", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app } = await createControlPlaneApp({ config });
  try {
    const healthResponse = await app.inject({ method: "GET", url: "/waggle/v1/health" });
    assert.equal(healthResponse.statusCode, 200);
    const health = healthResponse.json();
    assert.equal(health.status, "ok");
    assert.equal(health.storage.status, "healthy");

    const compatibilityResponse = await app.inject({ method: "GET", url: "/waggle/v1/compatibility" });
    assert.equal(compatibilityResponse.statusCode, 200);
    const compatibility = compatibilityResponse.json();
    assert.equal(compatibility.apiVersion, "waggle.v1");
    assert.equal(compatibility.protocolVersion, "waggle.v1alpha7");
    assert.match(compatibility.protocolSha, /^[a-f0-9]{64}$/);

    const bootstrapResponse = await app.inject({ method: "GET", url: "/waggle/v1/client/bootstrap" });
    assert.equal(bootstrapResponse.statusCode, 200);
    assert.equal(bootstrapResponse.json().capabilities.artifactCenter, true);
    assert.equal(bootstrapResponse.json().capabilities.artifactContent, true);
    assert.equal(bootstrapResponse.json().capabilities.artifactDownload, true);
    assert.equal(bootstrapResponse.json().capabilities.artifactRichPreview, false);
    assert.equal(bootstrapResponse.json().capabilities.artifactExport, false);

    const protocolResponse = await app.inject({ method: "GET", url: "/waggle/v1/protocol" });
    assert.equal(protocolResponse.statusCode, 200);
    assert.ok(protocolResponse.json().schemas.some((schema) => schema.typeName === "BusinessEffectProposal"));
    assert.ok(protocolResponse.json().schemas.some((schema) => schema.typeName === "ProviderBundle"));

    const openApiResponse = await app.inject({ method: "GET", url: "/waggle/v1/openapi.json" });
    assert.equal(openApiResponse.statusCode, 200);
    const openApi = openApiResponse.json();
    assert.equal(openApi.openapi, "3.1.0");
    assert.ok(openApi.paths["/waggle/v1/schemas/{schemaName}.json"]);
    assert.ok(openApi.paths["/waggle/v1/product-integrations"].get);
    assert.ok(openApi.paths["/waggle/v1/product-integrations"].post);
    assert.ok(openApi.paths["/waggle/v1/providers/bundles"].post);
    assert.ok(openApi.paths["/waggle/v1/providers/bundles/{providerId}"].get);
    assert.ok(openApi.paths["/waggle/v1/providers/installations"].post);
    assert.ok(openApi.paths["/waggle/v1/providers/installations/{installationId}"].get);
    assert.ok(openApi.paths["/waggle/v1/providers/installations/{installationId}/verify"].post);
    assert.ok(openApi.paths["/waggle/v1/providers/{providerId}/tools"].get);
    assert.ok(openApi.paths["/waggle/v1/providers/{providerId}/contexts"].get);
    assert.ok(openApi.paths["/waggle/v1/provider-availability"].post);
    assert.ok(openApi.paths["/waggle/v1/provider-availability"].get);
    assert.ok(openApi.paths["/waggle/v1/provider-availability/{availabilityId}"].patch);
    assert.ok(openApi.paths["/waggle/v1/provider-availability/{availabilityId}/disable"].post);
    assert.ok(openApi.paths["/waggle/v1/runs/{runId}/provider-surface"].get);
    assert.ok(openApi.paths["/waggle/v1/runs/{runId}/provider-surface/explain"].get);
    assert.ok(openApi.paths["/waggle/v1/contexts/validate"].post);
    assert.ok(openApi.components.schemas.ProductIntegrationManifest);
    assert.ok(openApi.components.schemas.ProviderBundle);
    assert.ok(openApi.components.schemas.ProviderBundleRegistryRecord);
    assert.ok(openApi.components.schemas.ProviderBundlesResponse);
    assert.ok(openApi.components.schemas.ProviderInstallation);
    assert.ok(openApi.components.schemas.FileSystemBinding);
    assert.ok(openApi.components.schemas.PublicProjectWorkspaceSummary);
    assert.ok(openApi.components.schemas.PublicProjectView);
    assert.ok(openApi.components.schemas.ListProjectsResponse);
    assert.ok(openApi.components.schemas.CreateProviderInstallationRequest);
    assert.ok(openApi.components.schemas.ProviderInstallationsResponse);
    assert.ok(openApi.components.schemas.ProviderAvailability);
    assert.ok(openApi.components.schemas.CreateProviderAvailabilityRequest);
    assert.ok(openApi.components.schemas.PatchProviderAvailabilityRequest);
    assert.ok(openApi.components.schemas.ProviderAvailabilityResponse);
    assert.ok(openApi.components.schemas.RunProviderSurface);
    assert.ok(openApi.components.schemas.RunProviderSurfaceResponse);
    assert.ok(openApi.components.schemas.RunProviderSurfaceExplainResponse);
    assert.ok(openApi.components.schemas.ContextDefinition);
    assert.ok(openApi.components.schemas.ContextDefinitionsValidationRequest);
    assert.ok(openApi.components.schemas.ContextDefinitionsValidationResponse);
    assert.ok(openApi.components.schemas.ProviderToolsResponse);
    assert.ok(openApi.components.schemas.ProviderContextsResponse);
    assert.ok(openApi.components.schemas.CallbackEventEnvelope);
    assert.ok(openApi.components.schemas.ConfirmationBridgeDefinition);
    assert.ok(openApi.components.schemas.ProductConfirmationDecision);
    assert.ok(openApi.components.schemas.ProductCommitResult);
    assert.ok(openApi.components.schemas.AgentRunRecord);
    assert.ok(openApi.components.schemas.ProjectArtifactsResponse);
    assert.ok(openApi.components.schemas.ProjectArtifactView);
    assert.ok(openApi.components.schemas.ProjectArtifactContentResponse);
    assert.ok(openApi.components.schemas.ProjectSessionsResponse);
    assert.ok(openApi.components.schemas.PublicProjectSessionView);
    assert.ok(openApi.components.schemas.RunEvent);
    assert.ok(openApi.components.schemas.ErrorResponse.properties.error.enum.includes("invalid_run_request"));
    assert.ok(openApi.components.schemas.ErrorResponse.properties.error.enum.includes("session_archived"));
    assert.ok(openApi.components.securitySchemes.bearerAuth);
    assert.equal(openApi.paths["/waggle/v1/sessions/{sessionId}/runs"].post.requestBody.content["application/json"].schema.$ref, "#/components/schemas/CreateSessionRunRequest");
    assert.equal(openApi.paths["/waggle/v1/sessions/{sessionId}/runs"].get.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/AgentRunListResponse");
    assert.equal(openApi.paths["/waggle/v1/runs/{runId}"].get.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/AgentRunRecord");
    assert.equal(openApi.paths["/waggle/v1/projects"].get.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/ListProjectsResponse");
    assert.ok(openApi.paths["/waggle/v1/projects:upsert"].post);
    assert.equal(openApi.paths["/waggle/v1/providers/installations"].post.requestBody.content["application/json"].schema.$ref, "#/components/schemas/CreateProviderInstallationRequest");
    assert.equal(openApi.paths["/waggle/v1/provider-availability"].post.requestBody.content["application/json"].schema.$ref, "#/components/schemas/CreateProviderAvailabilityRequest");
    assert.equal(openApi.paths["/waggle/v1/provider-availability"].get.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/ProviderAvailabilityResponse");
    assert.equal(openApi.paths["/waggle/v1/contexts/validate"].post.requestBody.content["application/json"].schema.$ref, "#/components/schemas/ContextDefinitionsValidationRequest");
    assert.equal(openApi.paths["/waggle/v1/contexts/validate"].post.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/ContextDefinitionsValidationResponse");
    assert.ok(openApi.paths["/waggle/v1/projects/{projectId}/artifacts"].get);
    assert.equal(openApi.paths["/waggle/v1/projects/{projectId}/artifacts"].get.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/ProjectArtifactsResponse");
    assert.equal(openApi.paths["/waggle/v1/projects/{projectId}/artifacts/{artifactId}/content"].get.responses["200"].content["application/json"].schema.$ref, "#/components/schemas/ProjectArtifactContentResponse");
    assert.ok(openApi.paths["/waggle/v1/projects/{projectId}/artifacts/{artifactId}/content"].get.responses["415"]);
    assert.ok(openApi.paths["/waggle/v1/projects/{projectId}/sessions"].post);
    assert.ok(openApi.paths["/waggle/v1/projects/{projectId}/sessions"].get);
    assert.ok(openApi.paths["/waggle/v1/sessions/{sessionId}/archive"].post);
    assert.equal(openApi.paths["/waggle/v1/sessions/{sessionId}/close"].post.deprecated, true);
    assert.ok(openApi.paths["/waggle/v1/projects/{projectId}/sessions/{sessionId}/archive"].post);
    assert.equal(openApi.paths["/waggle/v1/projects/{projectId}/sessions/{sessionId}/close"].post.deprecated, true);
    assert.ok(openApi.paths["/waggle/v1/runs/{runId}/events/stream"].get.responses["200"].content["text/event-stream"]);
    assert.ok(openApi.paths["/waggle/v1/runs/{runId}/events:stream"].get.responses["200"].content["text/event-stream"]);
    assert.ok(openApi.paths["/waggle/v1/dev/projects/{projectId}/workspace"].get);
    assert.ok(openApi.paths["/waggle/v1/dev/runs/{runId}/workspace-view"].get);
    assert.ok(openApi.paths["/waggle/v1/dev/runs/{runId}/workspace-operations"].get);

    const schemaResponse = await app.inject({ method: "GET", url: "/waggle/v1/schemas/BusinessEffectProposal.json" });
    assert.equal(schemaResponse.statusCode, 200);
    assert.equal(schemaResponse.json().$id, "waggle.sdk.BusinessEffectProposal");

    const missingSchemaResponse = await app.inject({ method: "GET", url: "/waggle/v1/schemas/UnknownContract.json" });
    assert.equal(missingSchemaResponse.statusCode, 404);
    assert.equal(missingSchemaResponse.json().error, "schema_not_found");

    const storageResponse = await app.inject({ method: "GET", url: "/waggle/v1/system/storage" });
    assert.equal(storageResponse.statusCode, 200);
    const storage = storageResponse.json();
    assert.equal(storage.profile, "desktop-local");
    assert.equal(storage.driver, "sqlite");
    assert.equal(storage.capabilities.supportsSingleWriterQueue, true);
    assert.equal(storage.hidesSecrets, true);

    const schemaContractsResponse = await app.inject({ method: "GET", url: "/waggle/v1/dev/schema-contracts" });
    assert.equal(schemaContractsResponse.statusCode, 200);
    assert.ok(schemaContractsResponse.json().schemas.some((schema) => schema.typeName === "RunnerWorkerPoolManifest"));

    const workerPoolsResponse = await app.inject({ method: "GET", url: "/waggle/v1/worker-pools" });
    assert.equal(workerPoolsResponse.statusCode, 200);
    const workerPools = workerPoolsResponse.json();
    assert.equal(workerPools.plan.defaultLifecycle, "long_running_worker");
    assert.ok(workerPools.pools.some((pool) => pool.poolId === "runner-product-api"));
    assert.ok(workerPools.schedulingDimensions.includes("runtime_adapter"));

    const workerPoolResponse = await app.inject({ method: "GET", url: "/waggle/v1/worker-pools/runner-product-api" });
    assert.equal(workerPoolResponse.statusCode, 200);
    assert.equal(workerPoolResponse.json().pool.workerProfile, "product_api");

    const missingWorkerPoolResponse = await app.inject({ method: "GET", url: "/waggle/v1/worker-pools/missing-pool" });
    assert.equal(missingWorkerPoolResponse.statusCode, 404);
    assert.equal(missingWorkerPoolResponse.json().error, "worker_pool_not_found");

    const runtimeAdaptersResponse = await app.inject({ method: "GET", url: "/waggle/v1/runtime-adapters" });
    assert.equal(runtimeAdaptersResponse.statusCode, 200);
    assert.equal(runtimeAdaptersResponse.json().contract.toolExecutorBoundary, "RuntimeToolExecutor");
    assert.ok(runtimeAdaptersResponse.json().adapters.some((adapter) => adapter.id === "pi-core" && adapter.healthy === true));

    const devRuntimeAdaptersResponse = await app.inject({ method: "GET", url: "/waggle/v1/dev/runtime-adapters" });
    assert.equal(devRuntimeAdaptersResponse.statusCode, 200);
    assert.equal(devRuntimeAdaptersResponse.json().adapters[0].id, runtimeAdaptersResponse.json().adapters[0].id);

    const runtimeAdapterHealthResponse = await app.inject({ method: "GET", url: "/waggle/v1/runtime-adapters/pi-core/health" });
    assert.equal(runtimeAdapterHealthResponse.statusCode, 200);
    assert.equal(runtimeAdapterHealthResponse.json().healthy, true);
    assert.equal(runtimeAdapterHealthResponse.json().status, "ready");

    const devConsoleResponse = await app.inject({ method: "GET", url: "/waggle/console" });
    assert.equal(devConsoleResponse.statusCode, 200);
    assert.match(devConsoleResponse.headers["content-type"], /text\/html/);
    assert.match(devConsoleResponse.body, /Waggle Dev Console/);
    assert.match(devConsoleResponse.body, /Real HTTP\/SSE client/);
    assert.match(devConsoleResponse.body, /\/waggle\/console\/app\.js/);

    const devConsoleScriptResponse = await app.inject({ method: "GET", url: "/waggle/console/app.js" });
    assert.equal(devConsoleScriptResponse.statusCode, 200);
    assert.match(devConsoleScriptResponse.headers["content-type"], /application\/javascript/);
    assert.match(devConsoleScriptResponse.body, /\/waggle\/v1\/projects/);
    assert.match(devConsoleScriptResponse.body, /\/waggle\/v1\/runtime-adapters/);
    assert.match(devConsoleScriptResponse.body, /\/waggle\/v1\/runs\/.*\/execute/);
    assert.match(devConsoleScriptResponse.body, /\/events\/stream/);
    assert.match(devConsoleScriptResponse.body, /\/confirmations\/.*\/decide/);

    const devConsoleCapabilitiesResponse = await app.inject({ method: "GET", url: "/waggle/v1/dev-console/capabilities" });
    assert.equal(devConsoleCapabilitiesResponse.statusCode, 200);
    assert.equal(devConsoleCapabilitiesResponse.json().clientSurface, "real_http_first_web_console");
    assert.equal(devConsoleCapabilitiesResponse.json().importsWaggleCore, false);

    const missingRuntimeAdapterResponse = await app.inject({ method: "GET", url: "/waggle/v1/runtime-adapters/missing-adapter/health" });
    assert.equal(missingRuntimeAdapterResponse.statusCode, 404);
    assert.equal(missingRuntimeAdapterResponse.json().error, "runtime_adapter_not_found");

    const sandboxProfilesResponse = await app.inject({ method: "GET", url: "/waggle/v1/sandbox-profiles" });
    assert.equal(sandboxProfilesResponse.statusCode, 200);
    assert.ok(sandboxProfilesResponse.json().profiles.some((profile) => profile.id === "coding-git-worktree-staged"));
    assert.equal(sandboxProfilesResponse.json().defaults.sandboxIsPolicyNotRunner, true);
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane creates and reads AgentSession and AgentRun records", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const services = await createControlPlaneServices(config);
  const { app } = await createControlPlaneApp({ config, services });
  try {
    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_test_http_1",
        productId: "sample.product",
        productSessionId: "product_session_http_1",
        workspaceId: "workspace_http_1",
        actorUserId: "user_http_1",
        packageRef: { id: "sample.assistant", version: "0.7.0" },
        metadata: { messages: [{ role: "user", content: "Create a safe run" }] }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);
    assert.equal(createSessionResponse.json().id, "session_test_http_1");

    const readSessionResponse = await app.inject({ method: "GET", url: "/waggle/v1/sessions/session_test_http_1" });
    assert.equal(readSessionResponse.statusCode, 200);
    assert.equal(readSessionResponse.json().productSessionId, "product_session_http_1");

    const createRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_1",
        inputRef: "input_ref_http_1",
        idempotencyKey: "idem_run_test_http_1",
        input: { type: "message", message: "Create a safe run" },
        contextPatch: { currentRoute: "/test" }
      }
    });
    assert.equal(createRunResponse.statusCode, 201);
    assert.equal(createRunResponse.json().sessionId, "session_test_http_1");
    assert.equal(createRunResponse.json().status, "worker_scheduled");
    assert.equal(createRunResponse.json().idempotencyKey, "idem_run_test_http_1");
    assert.deepEqual(createRunResponse.json().model, bigModelSelection);
    assert.equal(createRunResponse.json().runModelSurfaceId, "rms_run_test_http_1");
    assert.equal(createRunResponse.json().metadata.contextPacked, true);
    assert.equal("apiKey" in createRunResponse.json().metadata.modelSelection, false);
    assert.equal(createRunResponse.json().metadata.modelSurface.credentialSource, "env");
    assert.ok(createRunResponse.json().runPermissionBoundaryId.startsWith("rpb_"));
    assert.equal("workspaceId" in createRunResponse.json(), false);
    assert.equal("workspaceViewId" in createRunResponse.json(), false);

    const duplicateIdempotentRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_duplicate_not_used",
        inputRef: "input_ref_http_1",
        idempotencyKey: "idem_run_test_http_1",
        input: { type: "message", message: "Create a safe run" },
        contextPatch: { currentRoute: "/test" }
      }
    });
    assert.equal(duplicateIdempotentRunResponse.statusCode, 201);
    assert.equal(duplicateIdempotentRunResponse.json().id, "run_test_http_1");

    const conflictingIdempotentRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_conflict",
        inputRef: "input_ref_http_changed",
        idempotencyKey: "idem_run_test_http_1",
        input: { type: "message", message: "Different request" }
      }
    });
    assert.equal(conflictingIdempotentRunResponse.statusCode, 409);
    assert.equal(conflictingIdempotentRunResponse.json().error, "idempotency_conflict");

    const readRunResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1" });
    assert.equal(readRunResponse.statusCode, 200);
    assert.equal(readRunResponse.json().inputRef, "input_ref_http_1");
    assert.equal("workspaceId" in readRunResponse.json(), false);
    assert.equal("workspaceViewId" in readRunResponse.json(), false);

    const boundaryResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/run-permission-boundary" });
    assert.equal(boundaryResponse.statusCode, 200);
    assert.equal(boundaryResponse.json().kind, "RunPermissionBoundary");
    assert.equal(boundaryResponse.json().boundaryId, createRunResponse.json().runPermissionBoundaryId);
    assert.equal(boundaryResponse.json().runId, "run_test_http_1");
    assert.equal(boundaryResponse.json().modelRules.runModelSurfaceId, "rms_run_test_http_1");
    assert.deepEqual(boundaryResponse.json().modelRules.allowedProviderIds, ["zai"]);
    assert.equal(boundaryResponse.json().modelRules.rawCredentialVisibleToRuntime, false);
    assert.deepEqual(boundaryResponse.json().allowedTools, ["sample.read", "sample.propose", "waggle.memory.recall", "waggle.event.emit", "workspace.tree", "workspace.read", "workspace.glob", "workspace.search", "workspace.patch", "workspace.diff", "workspace.revert", "workspace.artifact.create"]);
    assert.ok(boundaryResponse.json().sandboxRules.some((rule) => rule.profileRef === "product-api-no-sandbox"));

    const modelSurfaceResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/run-model-surface" });
    assert.equal(modelSurfaceResponse.statusCode, 200);
    assert.equal(modelSurfaceResponse.json().runModelSurface.providerId, "zai");
    assert.equal(modelSurfaceResponse.json().runModelSurface.modelId, "glm-5.2");
    assert.equal(modelSurfaceResponse.json().runModelSurface.credentialSource, "env");
    assert.equal("apiKey" in modelSurfaceResponse.json().runModelSurface, false);

    const eventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/events" });
    assert.equal(eventsResponse.statusCode, 200);
    assert.deepEqual(eventsResponse.json().events.map((event) => event.type), [
      "run.created",
      "run.session_resolved",
      "run.package_loaded",
      "run.permission_boundary_compiled",
      "run.context_packed",
      "run.worker_scheduled"
    ]);
    assert.equal(eventsResponse.json().events[0].payload.productBusinessObjectsStored, undefined);
    assert.deepEqual(eventsResponse.json().events.map((event) => event.sequence), [1, 2, 3, 5, 6, 7]);

    const limitedEventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/events?fromSequence=3&limit=2" });
    assert.equal(limitedEventsResponse.statusCode, 200);
    assert.deepEqual(limitedEventsResponse.json().events.map((event) => event.sequence), [5, 6]);

    const afterSequenceEventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/events?afterSequence=3&limit=2" });
    assert.equal(afterSequenceEventsResponse.statusCode, 200);
    assert.deepEqual(afterSequenceEventsResponse.json().events.map((event) => event.sequence), [5, 6]);

    const traceResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/trace" });
    assert.equal(traceResponse.statusCode, 200);
    assert.equal(traceResponse.json().events.length, 7);
    assert.equal(traceResponse.json().events[4].payload.runPermissionBoundaryId, createRunResponse.json().runPermissionBoundaryId);

    const sessionRunsResponse = await app.inject({ method: "GET", url: "/waggle/v1/sessions/session_test_http_1/runs" });
    assert.equal(sessionRunsResponse.statusCode, 200);
    assert.deepEqual(sessionRunsResponse.json().runs.map((run) => run.id), ["run_test_http_1"]);
    assert.equal("workspaceId" in sessionRunsResponse.json().runs[0], false);
    assert.equal("workspaceViewId" in sessionRunsResponse.json().runs[0], false);

    const sessionWorldResponse = await app.inject({ method: "GET", url: "/waggle/v1/sessions/session_test_http_1/session-world" });
    assert.equal(sessionWorldResponse.statusCode, 200);
    assert.equal(sessionWorldResponse.json().environment.type, "product_api");
    assert.ok(sessionWorldResponse.json().permissionState.activeRunPermissionBoundaryIds.includes(createRunResponse.json().runPermissionBoundaryId));
    assert.ok(sessionWorldResponse.json().availableTools.some((tool) => tool.name === "sample.read"));

    const compactResponse = await app.inject({ method: "POST", url: "/waggle/v1/sessions/session_test_http_1/compact" });
    assert.equal(compactResponse.statusCode, 200);
    assert.equal(compactResponse.json().metadata.sessionSummary.runCount, 1);

    const messagesResponse = await app.inject({ method: "GET", url: "/waggle/v1/sessions/session_test_http_1/messages" });
    assert.equal(messagesResponse.statusCode, 200);
    assert.equal(messagesResponse.json().messages.length, 1);
    assert.equal(messagesResponse.json().messages[0].content, "Create a safe run");
    assert.equal(messagesResponse.json().messages[0].metadata.runId, "run_test_http_1");
    assert.equal(messagesResponse.json().messages[0].metadata.status, "accepted");

    const confirmationResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/runs/run_test_http_1/confirm",
      payload: {
        proposalId: "proposal_http_1",
        decision: "confirmed",
        confirmedBy: "user_http_1",
        productExecution: { status: "executed", businessEffectIds: ["business_effect_1"] }
      }
    });
    assert.equal(confirmationResponse.statusCode, 201);
    assert.equal(confirmationResponse.json().confirmation.proposalId, "proposal_http_1");
    assert.equal(confirmationResponse.json().traceRef, "trace_run_test_http_1_0008");

    const legacyConfirmationResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/runs/run_test_http_1/confirmations",
      payload: {
        proposalId: "proposal_http_legacy_1",
        decision: "rejected",
        confirmedBy: "user_http_1"
      }
    });
    assert.equal(legacyConfirmationResponse.statusCode, 201);
    assert.equal(legacyConfirmationResponse.json().confirmation.proposalId, "proposal_http_legacy_1");

    const topLevelConfirmationResponse = await app.inject({ method: "GET", url: "/waggle/v1/confirmations/proposal_http_legacy_1" });
    assert.equal(topLevelConfirmationResponse.statusCode, 200);
    assert.equal(topLevelConfirmationResponse.json().id, "proposal_http_legacy_1");

    const topLevelConfirmationDecisionResponse = await app.inject({ method: "POST", url: "/waggle/v1/confirmations/proposal_http_legacy_1/decide", payload: { decision: "approved", decidedBy: "user_http_1" } });
    assert.equal(topLevelConfirmationDecisionResponse.statusCode, 409);
    assert.equal(topLevelConfirmationDecisionResponse.json().error, "confirmation_already_decided");

    await services.storage.repositories.traceEvents.create({
      id: "trace_run_test_http_1_10",
      runId: "run_test_http_1",
      sequence: 10,
      timestamp: "2026-05-31T00:00:10.000Z",
      type: "confirmation.required",
      actor: "permission_guard",
      payload: { confirmationId: "confirmation_shell_http_1", kind: "shell_command", owner: "waggle", title: "Approve shell command?", reason: "shell_policy_default_ask", riskLevel: "medium", toolCallId: "tool_call_shell_http_1", toolName: "shell.exec", commandPreview: "node --version", requiredReview: "command", allowedDecisions: ["approve_once", "deny"] },
      redactionLevel: "partial"
    });
    const pendingConfirmationsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/confirmations" });
    assert.equal(pendingConfirmationsResponse.statusCode, 200);
    const pendingShellConfirmation = pendingConfirmationsResponse.json().confirmations.find((candidate) => candidate.id === "confirmation_shell_http_1");
    assert.equal(pendingShellConfirmation.status, "pending");
    assert.equal(pendingShellConfirmation.commandPreview, "node --version");
    const confirmationEventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/events?fromSequence=9" });
    assert.equal(confirmationEventsResponse.statusCode, 200);
    assert.equal(confirmationEventsResponse.json().events[0].type, "confirmation.required");
    assert.equal(confirmationEventsResponse.json().events[0].correlation.confirmationId, "confirmation_shell_http_1");
    assert.equal("commandPreview" in confirmationEventsResponse.json().events[0].payload, false);

    const shellDecisionResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_test_http_1/confirmations/confirmation_shell_http_1/decide", payload: { decision: "approve", decidedBy: "user_http_1" } });
    assert.equal(shellDecisionResponse.statusCode, 201);
    assert.equal(shellDecisionResponse.json().confirmation.proposalId, "confirmation_shell_http_1");
    const replayedShellDecisionResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_test_http_1/confirmations/confirmation_shell_http_1/decide", payload: { decision: "approve", decidedBy: "user_http_1" } });
    assert.equal(replayedShellDecisionResponse.statusCode, 200);
    assert.equal(replayedShellDecisionResponse.json().replayed, true);
    const conflictingShellDecisionResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_test_http_1/confirmations/confirmation_shell_http_1/decide", payload: { decision: "deny", decidedBy: "user_http_1" } });
    assert.equal(conflictingShellDecisionResponse.statusCode, 409);
    assert.equal(conflictingShellDecisionResponse.json().error, "confirmation_already_decided");

    const invalidConfirmationResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_test_http_1/confirmations", payload: { decision: "confirmed" } });
    assert.equal(invalidConfirmationResponse.statusCode, 400);
    assert.equal(invalidConfirmationResponse.json().error, "invalid_confirmation_request");

    const diffNotReadyConfirmationResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_test_http_1/confirmations", payload: { proposalId: "proposal_http_diff_missing_1", decision: "confirmed", confirmedBy: "user_http_1", metadata: { kind: "file_modification", requiredReview: "diff" } } });
    assert.equal(diffNotReadyConfirmationResponse.statusCode, 409);
    assert.equal(diffNotReadyConfirmationResponse.json().errorCode, "DIFF_NOT_READY");

    const cancelResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_test_http_1/cancel", payload: { reason: "user_cancelled" } });
    assert.equal(cancelResponse.statusCode, 200);
    assert.equal(cancelResponse.json().status, "cancelled");
    assert.equal(cancelResponse.json().failure.reason, "user_cancelled");
    assert.equal("workspaceId" in cancelResponse.json(), false);
    assert.equal("workspaceViewId" in cancelResponse.json(), false);

    const cancelAgainResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_test_http_1/cancel" });
    assert.equal(cancelAgainResponse.statusCode, 409);
    assert.equal(cancelAgainResponse.json().error, "run_already_terminal");

    const cancelledTraceResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/trace" });
    assert.equal(cancelledTraceResponse.statusCode, 200);
    assert.deepEqual(cancelledTraceResponse.json().events.map((event) => event.sequence), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    assert.equal(cancelledTraceResponse.json().events[7].type, "confirmation.recorded");
    assert.equal(cancelledTraceResponse.json().events[8].type, "confirmation.recorded");
    assert.equal(cancelledTraceResponse.json().events[9].type, "confirmation.required");
    assert.equal(cancelledTraceResponse.json().events[10].type, "confirmation.recorded");
    assert.equal(cancelledTraceResponse.json().events[11].type, "run.cancelled");

    const archiveResponse = await app.inject({ method: "POST", url: "/waggle/v1/sessions/session_test_http_1/archive" });
    assert.equal(archiveResponse.statusCode, 200);
    assert.equal(archiveResponse.json().status, "archived");
    assert.equal("closedAt" in archiveResponse.json(), false);

    const closeResponse = await app.inject({ method: "POST", url: "/waggle/v1/sessions/session_test_http_1/close" });
    assert.equal(closeResponse.statusCode, 200);
    assert.equal(closeResponse.json().status, "archived");

    const archivedRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_archived_rejected",
        inputRef: "input_ref_http_archived_rejected",
        input: { type: "message", message: "Should not run" }
      }
    });
    assert.equal(archivedRunResponse.statusCode, 409);
    assert.equal(archivedRunResponse.json().error, "session_archived");
    assert.equal(archivedRunResponse.json().message, "Archived sessions cannot accept new runs. Create or select an active session.");

    const auditResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/audit" });
    assert.equal(auditResponse.statusCode, 200);
    assert.equal(auditResponse.json().records[0].action, "run_permission_boundary.compiled");
    assert.deepEqual(auditResponse.json().records[0].details, { recordRef: auditResponse.json().records[0].id });

    const permissionsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/permissions" });
    assert.equal(permissionsResponse.statusCode, 200);
    assert.equal(permissionsResponse.json().runPermissionBoundary.boundaryId, createRunResponse.json().runPermissionBoundaryId);
    assert.deepEqual(permissionsResponse.json().permissionDecisions, []);

    const explainPermissionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/explain/permission",
      payload: { runId: "run_test_http_1", toolName: "sample.read" }
    });
    assert.equal(explainPermissionResponse.statusCode, 200);
    assert.equal(explainPermissionResponse.json().decision, "allow");

    const explainBoundaryResponse = await app.inject({ method: "POST", url: "/waggle/v1/explain/run-permission-boundary", payload: { runId: "run_test_http_1" } });
    assert.equal(explainBoundaryResponse.statusCode, 200);
    assert.equal(explainBoundaryResponse.json().boundaryId, createRunResponse.json().runPermissionBoundaryId);

    const explainSessionWorldResponse = await app.inject({ method: "POST", url: "/waggle/v1/explain/session-world", payload: { sessionId: "session_test_http_1" } });
    assert.equal(explainSessionWorldResponse.statusCode, 200);
    assert.equal(explainSessionWorldResponse.json().sessionId, "session_test_http_1");

    const legacyExplainToolCallResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/dev/explain/tool-call",
      payload: { runId: "run_test_http_1", toolName: "sample.read" }
    });
    assert.equal(legacyExplainToolCallResponse.statusCode, 200);
    assert.equal(legacyExplainToolCallResponse.json().permission.decision, "allow");

    const missingEventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_missing/events" });
    assert.equal(missingEventsResponse.statusCode, 404);
    assert.equal(missingEventsResponse.json().error, "run_not_found");

    const productSubmittedBoundaryResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_rejected_boundary",
        runPermissionBoundaryId: "rpb_product_submitted"
      }
    });
    assert.equal(productSubmittedBoundaryResponse.statusCode, 400);
    assert.equal(productSubmittedBoundaryResponse.json().error, "invalid_run_request");

    const productSubmittedPackageRefResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_rejected_package_ref",
        packageRef: { id: "sample.other", version: "0.7.0" }
      }
    });
    assert.equal(productSubmittedPackageRefResponse.statusCode, 400);
    assert.equal(productSubmittedPackageRefResponse.json().error, "invalid_run_request");

    const productSubmittedWorkerResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_rejected_worker",
        workerId: "worker_spoofed_by_product"
      }
    });
    assert.equal(productSubmittedWorkerResponse.statusCode, 400);
    assert.equal(productSubmittedWorkerResponse.json().error, "invalid_run_request");

    const rawModelKeyResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_rejected_raw_model_key",
        input: { type: "message", message: "Do not accept raw provider keys" },
        model: { providerId: "zai", model: "glm-5.1", apiKey: "secret" }
      }
    });
    assert.equal(rawModelKeyResponse.statusCode, 400);
    assert.equal(rawModelKeyResponse.json().error, "invalid_run_request");

    const nestedRawModelKeyResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_rejected_nested_raw_model_key",
        input: { type: "message", message: "Do not accept nested raw provider keys" },
        model: { providerId: "zai", model: "glm-5.1", credentialRef: { kind: "env", ref: "ZAI_API_KEY", api_key: "secret" } }
      }
    });
    assert.equal(nestedRawModelKeyResponse.statusCode, 400);
    assert.equal(nestedRawModelKeyResponse.json().error, "invalid_run_request");

    const rawModelKeyInBaseUrlResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_rejected_raw_model_key_base_url",
        input: { type: "message", message: "Do not accept raw provider keys in model URLs" },
        model: { providerId: "zai", model: "glm-5.1", baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4?api_key=secret", credentialRef: { kind: "env", ref: "ZAI_API_KEY" } }
      }
    });
    assert.equal(rawModelKeyInBaseUrlResponse.statusCode, 400);
    assert.equal(rawModelKeyInBaseUrlResponse.json().error, "invalid_run_request");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane coalesces concurrent idempotent Session Run creation without executing it", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-idempotent-run-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });
  const services = await createControlPlaneServices(config);
  const { app } = await createControlPlaneApp({ config, services });
  try {
    const session = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_concurrent_idempotent_run",
        productId: "sample.product",
        productSessionId: "product_session_concurrent_idempotent_run",
        workspaceId: "workspace_concurrent_idempotent_run",
        actorUserId: "user_concurrent_idempotent_run",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(session.statusCode, 201);
    const payload = {
      input: { type: "message", message: "Create one run across a concurrent retry" },
      runOptions: { idempotencyKey: "idem_run_concurrent_http_1" }
    };
    const [createdA, createdB] = await Promise.all([
      app.inject({ method: "POST", url: "/waggle/v1/sessions/session_concurrent_idempotent_run/runs", payload }),
      app.inject({ method: "POST", url: "/waggle/v1/sessions/session_concurrent_idempotent_run/runs", payload })
    ]);
    assert.equal(createdA.statusCode, 201);
    assert.equal(createdB.statusCode, 201);
    assert.equal(createdA.json().id, createdB.json().id);
    assert.equal(createdA.json().status, "worker_scheduled");
    const events = (await app.inject({ method: "GET", url: `/waggle/v1/runs/${createdA.json().id}/events` })).json().events;
    assert.equal(events.filter((event) => event.type === "run.created").length, 1);
    assert.equal(events.filter((event) => event.type === "run.started").length, 0);
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane stores run model inline API keys as redacted run-scoped secrets", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-model-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });
  const services = await createControlPlaneServices(config);
  const { app } = await createControlPlaneApp({ config, services });
  try {
    const session = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_model_inline_key",
        productId: "sample.product",
        productSessionId: "product_session_model_inline_key",
        workspaceId: "workspace_model_inline_key",
        actorUserId: "user_model_inline_key",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(session.statusCode, 201);

    const run = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_model_inline_key/runs",
      payload: {
        id: "run_model_inline_key",
        input: { type: "message", message: "Use BYOK only for this run" },
        modelRequest: {
          providerId: "zai",
          modelId: "glm-5.1",
          credential: { type: "inline_api_key", apiKey: "sk-inline-test-secret", persist: false, ttlSeconds: 60 },
          reason: "test run scoped byok"
        }
      }
    });
    assert.equal(run.statusCode, 201);
    assert.equal(JSON.stringify(run.json()).includes("sk-inline-test-secret"), false);
    assert.equal(run.json().metadata.modelRequest.credential.redacted, true);
    assert.equal(run.json().metadata.modelSurface.credentialSource, "run_ephemeral");

    const surface = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_model_inline_key/run-model-surface" });
    assert.equal(surface.statusCode, 200);
    assert.equal(surface.json().runModelSurface.credentialSource, "run_ephemeral");
    assert.match(surface.json().runModelSurface.credentialRef, /^secret:\/\/waggle\/runs\/run_model_inline_key\/model\/zai$/);
    assert.equal(JSON.stringify(surface.json()).includes("sk-inline-test-secret"), false);

    const evidence = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_model_inline_key/evidence" });
    assert.equal(evidence.statusCode, 200);
    assert.equal(evidence.json().runModelSurface.credentialSource, "run_ephemeral");
    assert.equal(JSON.stringify(evidence.json()).includes("sk-inline-test-secret"), false);

    const invalidPersistentInline = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_model_inline_key/runs",
      payload: {
        id: "run_model_inline_key_invalid",
        input: { type: "message", message: "Should fail" },
        modelRequest: { providerId: "zai", modelId: "glm-5.1", credential: { type: "inline_api_key", apiKey: "sk-inline-test-secret", persist: true } }
      }
    });
    assert.equal(invalidPersistentInline.statusCode, 400);
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane exposes the runtime model catalog and resolves reusable model connections", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-model-connection-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });
  const { app } = await createControlPlaneApp({ config });
  try {
    const catalogResponse = await app.inject({ method: "GET", url: "/waggle/v1/model-catalog" });
    assert.equal(catalogResponse.statusCode, 200);
    const catalog = catalogResponse.json();
    assert.match(catalog.version, /^sha256:/);
    assert.equal(catalog.source.id, "pi-ai-model-registry");
    assert.equal(catalog.source.version, "pi-ai@0.80.10");
    const zai = catalog.providers.find((provider) => provider.id === "zai");
    assert.ok(zai);
    assert.equal(zai.kind, "openai-chat-completions");
    assert.equal(zai.defaultBaseURL, "https://api.z.ai/api/coding/paas/v4");
    assert.deepEqual(zai.models["glm-5.2"], {
      name: "GLM-5.2",
      providerKind: "openai-chat-completions",
      supportsToolCalling: true,
      supportsReasoning: true,
      supportsVision: false,
      contextWindow: 1_000_000,
      maxOutputTokens: 131_072
    });
    assert.equal("supportsJsonSchema" in zai.models["glm-5.2"], false);

    const connectionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/model-connections",
      payload: {
        id: "mconn_test_zai",
        displayName: "Test Z.ai",
        providerId: "zai",
        providerKind: "anthropic-messages",
        scope: { type: "user", userId: "user_model_connection" },
        models: { "glm-5.2": {} },
        defaultModelId: "glm-5.2",
        credential: { type: "env_ref", envKey: "ZAI_API_KEY" },
        source: "catalog",
        catalogVersion: catalog.version
      }
    });
    assert.equal(connectionResponse.statusCode, 201);
    assert.equal(connectionResponse.json().providerKind, zai.kind);
    assert.equal(connectionResponse.json().credential.envKey, "ZAI_API_KEY");
    assert.equal(JSON.stringify(connectionResponse.json()).includes("apiKey"), false);

    const listResponse = await app.inject({ method: "GET", url: "/waggle/v1/model-connections" });
    assert.equal(listResponse.statusCode, 200);
    assert.equal(listResponse.json().modelConnections.length, 1);

    const sessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_model_connection",
        productId: "sample.product",
        productSessionId: "product_session_model_connection",
        workspaceId: "workspace_model_connection",
        actorUserId: "user_model_connection",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(sessionResponse.statusCode, 201);

    const runResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_model_connection/runs",
      payload: {
        id: "run_model_connection",
        input: { type: "message", message: "Use the registered model connection" },
        modelRequest: { connectionId: "mconn_test_zai" }
      }
    });
    assert.equal(runResponse.statusCode, 201);
    assert.equal(runResponse.json().metadata.modelSurface.connectionId, "mconn_test_zai");
    assert.equal(runResponse.json().metadata.modelSurface.catalogVersion, catalog.version);
    assert.equal(runResponse.json().metadata.modelSurface.modelId, "glm-5.2");
    assert.equal(runResponse.json().metadata.modelSurface.credentialSource, "env");
    assert.equal(JSON.stringify(runResponse.json()).includes("apiKey"), false);

    const surfaceResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_model_connection/run-model-surface" });
    assert.equal(surfaceResponse.statusCode, 200);
    assert.equal(surfaceResponse.json().runModelSurface.connectionId, "mconn_test_zai");
    assert.equal(surfaceResponse.json().runModelSurface.modelId, "glm-5.2");
    assert.equal(surfaceResponse.json().runModelSurface.credentialSource, "env");
    assert.equal(JSON.stringify(surfaceResponse.json()).includes("apiKey"), false);

    const evidenceResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_model_connection/evidence" });
    assert.equal(evidenceResponse.statusCode, 200);
    assert.equal(evidenceResponse.json().runModelSurface.connectionId, "mconn_test_zai");
    assert.equal(evidenceResponse.json().runModelSurface.modelId, "glm-5.2");
    assert.equal(JSON.stringify(evidenceResponse.json()).includes("apiKey"), false);

    const conflictingResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_model_connection/runs",
      payload: {
        id: "run_model_connection_conflict",
        input: { type: "message", message: "Do not mix connection and endpoint fields" },
        modelRequest: { connectionId: "mconn_test_zai", baseUrl: "https://example.com/v1" }
      }
    });
    assert.notEqual(conflictingResponse.statusCode, 201);
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane creates Project-first run with internal workspace view", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app, services } = await createControlPlaneApp({ config });
  try {
    const createProjectResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: {
        displayName: "Yong Honeydo Project",
        externalRef: "honeydo:user:yong:default",
        external: {
          provider: "honeydo",
          tenantRef: "honeydo-user-yong",
          projectRef: "default"
        },
        templateId: "desktop-default",
        filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, accessMode: "staged_write", shellMode: "ask" }
      }
    });
    assert.equal(createProjectResponse.statusCode, 201);
    const project = createProjectResponse.json().project;
    assert.match(project.projectId, /^prj_/);
    assert.equal(project.displayName, "Yong Honeydo Project");
    assert.equal(project.external.externalRef, "honeydo:user:yong:default");
    assert.equal(project.metadata.createdFromTemplate, "desktop-default");
    assert.equal("kind" in project, false);
    assert.equal("source" in project, false);
    assert.equal("workspace" in project, false);
    assert.equal("defaultWorkspaceId" in project, false);

    const templatesResponse = await app.inject({ method: "GET", url: "/waggle/v1/project-templates" });
    assert.equal(templatesResponse.statusCode, 200);
    assert.ok(templatesResponse.json().templates.some((template) => template.id === "desktop-default"));

    const templateResponse = await app.inject({ method: "GET", url: "/waggle/v1/project-templates/desktop-default" });
    assert.equal(templateResponse.statusCode, 200);
    assert.equal(templateResponse.json().id, "desktop-default");

    const templatePreviewResponse = await app.inject({ method: "POST", url: "/waggle/v1/project-templates/product-provider-default/preview", payload: { displayName: "Preview Product Project" } });
    assert.equal(templatePreviewResponse.statusCode, 200);
    assert.equal(templatePreviewResponse.json().metadata.createdFromTemplate, "product-provider-default");
    assert.equal(templatePreviewResponse.json().filesystem.driver, "managed_workspace");

    const capabilitiesResponse = await app.inject({ method: "GET", url: "/waggle/v1/capabilities" });
    assert.equal(capabilitiesResponse.statusCode, 200);
    assert.ok(capabilitiesResponse.json().capabilities.some((capability) => capability.providerId === "waggle.filesystem"));

    const projectCapabilitiesResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/capabilities` });
    assert.equal(projectCapabilitiesResponse.statusCode, 200);
    assert.ok(projectCapabilitiesResponse.json().bindings.some((binding) => binding.providerId === "waggle.filesystem" && binding.capabilities.includes("workspace.read")));
    assert.ok(projectCapabilitiesResponse.json().bindings.some((binding) => binding.providerId === "waggle.runtime" && binding.capabilities.includes("tool_proxy")));

    const filesystemResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/filesystem` });
    assert.equal(filesystemResponse.statusCode, 200);
    assert.equal(filesystemResponse.json().filesystem.driver, "process_local");
    assert.equal(filesystemResponse.json().filesystem.placement, "desktop_local");

    const filesystemVerifyResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${project.projectId}/filesystem/verify` });
    assert.equal(filesystemVerifyResponse.statusCode, 200);
    assert.equal(filesystemVerifyResponse.json().verification.status, "ok");

    const bindCapabilityResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${project.projectId}/capabilities`, payload: { providerId: "waggle.project-memory", capabilities: ["memory.read"] } });
    assert.equal(bindCapabilityResponse.statusCode, 201);
    assert.equal(bindCapabilityResponse.json().binding.providerId, "waggle.project-memory");

    const upsertProjectResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects:upsert",
      payload: {
        displayName: "Yong Honeydo Project Updated",
        externalRef: "honeydo:user:yong:default",
        external: { provider: "honeydo", tenantRef: "honeydo-user-yong", projectRef: "default" },
        templateId: "desktop-default",
        filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, accessMode: "staged_write", shellMode: "ask" }
      }
    });
    assert.equal(upsertProjectResponse.statusCode, 200);
    assert.equal(upsertProjectResponse.json().project.projectId, project.projectId);
    assert.equal(upsertProjectResponse.json().project.displayName, "Yong Honeydo Project Updated");
    assert.equal("workspace" in upsertProjectResponse.json().project, false);

    const productTemplateUpsertResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects:upsert",
      payload: {
        displayName: "Yong Honeydo Project Product Mode",
        externalRef: "honeydo:user:yong:default",
        external: { provider: "honeydo", tenantRef: "honeydo-user-yong", projectRef: "default" },
        templateId: "product-provider-default"
      }
    });
    assert.equal(productTemplateUpsertResponse.statusCode, 200);
    const productTemplateCapabilitiesResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/capabilities` });
    assert.equal(productTemplateCapabilitiesResponse.statusCode, 200);
    assert.equal(productTemplateCapabilitiesResponse.json().bindings.some((binding) => binding.providerId === "waggle.shell" && binding.status === "active"), false);
    assert.equal(productTemplateCapabilitiesResponse.json().bindings.some((binding) => binding.providerId === "waggle.project-memory" && binding.status === "active"), true);

    const desktopTemplateRestoreResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects:upsert",
      payload: {
        displayName: "Yong Honeydo Project Updated",
        externalRef: "honeydo:user:yong:default",
        external: { provider: "honeydo", tenantRef: "honeydo-user-yong", projectRef: "default" },
        templateId: "desktop-default",
        filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, accessMode: "staged_write", shellMode: "ask" }
      }
    });
    assert.equal(desktopTemplateRestoreResponse.statusCode, 200);

    const patchProjectResponse = await app.inject({ method: "PATCH", url: `/waggle/v1/projects/${project.projectId}`, payload: { displayName: "Yong Honeydo Project Patched" } });
    assert.equal(patchProjectResponse.statusCode, 200);
    assert.equal(patchProjectResponse.json().project.displayName, "Yong Honeydo Project Patched");

    const projectsResponse = await app.inject({ method: "GET", url: "/waggle/v1/projects" });
    assert.equal(projectsResponse.statusCode, 200);
    assert.deepEqual(projectsResponse.json().projects.map((candidate) => candidate.projectId), [project.projectId]);

    const invalidProjectFilterResponse = await app.inject({ method: "GET", url: "/waggle/v1/projects?sourceType=local_fs" });
    assert.equal(invalidProjectFilterResponse.statusCode, 400);
    assert.equal(invalidProjectFilterResponse.json().error, "project_source_filter_removed");

    const projectPackagesResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/agent-packages` });
    assert.equal(projectPackagesResponse.statusCode, 200);
    assert.ok(projectPackagesResponse.json().packages.some((candidate) => candidate.packageId === "sample.assistant"));
    assert.ok(projectPackagesResponse.json().packages.some((candidate) => candidate.packageId === "waggle.default-assistant"));

    const builtInDefaultRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/runs`,
      payload: { actorRef: "user:default", input: { task: "Use built-in default assistant" } }
    });
    assert.equal(builtInDefaultRunResponse.statusCode, 201);
    assert.equal(builtInDefaultRunResponse.json().agentPackageId, "waggle.default-assistant");
    assert.equal(builtInDefaultRunResponse.json().resolvedAgentPackageSource, "waggle_builtin_default");
    assert.equal(builtInDefaultRunResponse.json().resolvedAgentId, "default");
    assert.equal(builtInDefaultRunResponse.json().resolvedAgentSource, "package_default");
    const builtInDefaultModelSurfaceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${builtInDefaultRunResponse.json().runId}/run-model-surface` });
    assert.equal(builtInDefaultModelSurfaceResponse.statusCode, 200);
    assert.deepEqual(builtInDefaultModelSurfaceResponse.json().runModelSurface.settings, { reasoningEffort: "medium", maxOutputTokens: 4096 });

    const bindProjectPackageResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${project.projectId}/agent-packages`, payload: { packageId: "sample.assistant", versionRange: "^0.7.0", defaultFor: ["chat"], defaultAgentId: "default" } });
    assert.equal(bindProjectPackageResponse.statusCode, 201);
    assert.equal(bindProjectPackageResponse.json().binding.projectId, project.projectId);
    assert.equal(bindProjectPackageResponse.json().binding.packageId, "sample.assistant");
    assert.equal(bindProjectPackageResponse.json().binding.enabled, true);
    assert.equal(bindProjectPackageResponse.json().binding.defaultAgentId, "default");

    const projectDefaultRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/runs`,
      payload: { actorRef: "user:yong", input: { task: "Use project default package" } }
    });
    assert.equal(projectDefaultRunResponse.statusCode, 201);
    assert.equal(projectDefaultRunResponse.json().agentPackageId, "sample.assistant");
    assert.equal(projectDefaultRunResponse.json().resolvedAgentPackageSource, "project_default");
    assert.equal(projectDefaultRunResponse.json().resolvedAgentId, "default");
    assert.equal(projectDefaultRunResponse.json().resolvedAgentSource, "project_default");

    const explicitAgentRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/runs`,
      payload: { agentPackageId: "sample.assistant", agentId: "default", actorRef: "user:yong", input: { task: "Use explicit package-scoped agent" } }
    });
    assert.equal(explicitAgentRunResponse.statusCode, 201);
    assert.equal(explicitAgentRunResponse.json().agentPackageId, "sample.assistant");
    assert.equal(explicitAgentRunResponse.json().resolvedAgentId, "default");
    assert.equal(explicitAgentRunResponse.json().resolvedAgentSource, "request");

    const multiAgentPackage = {
      ...createPackageManifest("test.multi-agent", "0.1.0"),
      defaultAgentId: "leader",
      agents: [
        { agentId: "leader", displayName: "Leader", role: "lead", runnable: { fromRunRequest: true, default: true }, delegation: { canDelegateTo: ["executor"] }, policyOverlay: { allowedTools: ["sample.read"] } },
        { agentId: "executor", displayName: "Executor", role: "executor", runnable: { fromRunRequest: false }, delegation: { canBeDelegatedBy: ["leader"] }, policyOverlay: { allowedTools: ["sample.read"] } }
      ],
      toolManifest: { allowedTools: ["sample.read"] },
      tools: [{ name: "sample.read", required: true, decision: "allow", reason: "test" }]
    };
    await services.storage.repositories.agentPackages.upsert(multiAgentPackage);
    const nonRunnableAgentRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/runs`,
      payload: { agentPackageId: "test.multi-agent", agentId: "executor", actorRef: "user:yong", input: { task: "Should not run executor directly" } }
    });
    assert.equal(nonRunnableAgentRunResponse.statusCode, 409);
    assert.equal(nonRunnableAgentRunResponse.json().error, "agent_not_runnable");

    const projectDoctorResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/doctor` });
    assert.equal(projectDoctorResponse.statusCode, 200);
    assert.equal(projectDoctorResponse.json().status, "ok");
    assert.equal(projectDoctorResponse.json().project.projectId, project.projectId);
    assert.equal("defaultWorkspaceId" in projectDoctorResponse.json().project, false);

    const workspacesResponse = await app.inject({ method: "GET", url: `/waggle/internal/v1/projects/${project.projectId}/workspaces` });
    assert.equal(workspacesResponse.statusCode, 200);
    assert.equal(workspacesResponse.json().workspaces.length, 1);
    const internalWorkspace = workspacesResponse.json().workspaces[0];
    assert.equal(internalWorkspace.projectId, project.projectId);
    assert.equal(internalWorkspace.rootPath, tempDir);
    assert.equal(workspacesResponse.json().workspaces[0].role, "project_home");

    const devProjectWorkspaceResponse = await app.inject({ method: "GET", url: `/waggle/v1/dev/projects/${project.projectId}/workspace` });
    assert.equal(devProjectWorkspaceResponse.statusCode, 200);
    assert.equal(devProjectWorkspaceResponse.json().workspaces.length, 1);
    assert.equal(devProjectWorkspaceResponse.json().workspaces[0].id, internalWorkspace.id);

    const createRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/runs`,
      payload: {
        agentPackageId: "sample.assistant",
        actorRef: "user:yong",
        input: { task: "Summarize this project" },
        idempotencyKey: "project-run-001"
      }
    });
    assert.equal(createRunResponse.statusCode, 201);
    const run = createRunResponse.json();
    assert.equal(run.projectId, project.projectId);
    assert.equal(run.agentPackageId, "sample.assistant");
    assert.equal(run.resolvedAgentId, "default");
    assert.equal(run.resolvedAgentSource, "package_default");
    assert.equal("workspaceId" in run, false);
    assert.equal("workspaceViewId" in run, false);
    assert.equal("workspace" in run, false);

    const workspaceViewResponse = await app.inject({ method: "GET", url: `/waggle/internal/v1/runs/${run.runId}/workspace-view` });
    assert.equal(workspaceViewResponse.statusCode, 200);
    assert.equal(workspaceViewResponse.json().workspaceView.projectId, project.projectId);
    assert.equal(workspaceViewResponse.json().workspaceView.workspaceId, internalWorkspace.id);
    const artifactContent = "# Summary\n\nGoverned artifact.\n";
    const artifactHash = `sha256:${createHash("sha256").update(artifactContent).digest("hex")}`;
    const artifactDirectory = join(workspaceViewResponse.json().workspaceView.artifactDir, "artifacts");
    mkdirSync(artifactDirectory, { recursive: true });
    writeFileSync(join(artifactDirectory, "summary.md"), artifactContent, "utf8");

    const devWorkspaceViewResponse = await app.inject({ method: "GET", url: `/waggle/v1/dev/runs/${run.runId}/workspace-view` });
    assert.equal(devWorkspaceViewResponse.statusCode, 200);
    assert.equal(devWorkspaceViewResponse.json().workspaceView.id, workspaceViewResponse.json().workspaceView.id);

    await services.storage.repositories.workspaceFileOperations.create({
      id: `wfo_${run.runId}_test_patch`,
      projectId: project.projectId,
      workspaceId: internalWorkspace.id,
      runId: run.runId,
      toolCallId: "tool_call_test_patch",
      operation: "patch",
      path: "README.md",
      decision: "allow",
      reason: "test_workspace_patch_evidence",
      diffRef: "patches/tool_call_test_patch.patch",
      createdAt: new Date().toISOString()
    });
    await services.storage.repositories.workspaceFileOperations.create({
      id: `wfo_${run.runId}_test_denied_patch`,
      projectId: project.projectId,
      workspaceId: internalWorkspace.id,
      runId: run.runId,
      toolCallId: "tool_call_test_denied_patch",
      operation: "patch",
      path: "SECRET.md",
      decision: "deny",
      reason: "test_workspace_patch_denied",
      createdAt: new Date().toISOString()
    });
    await services.storage.repositories.workspaceFileOperations.create({
      id: `wfo_${run.runId}_test_artifact`,
      projectId: project.projectId,
      workspaceId: internalWorkspace.id,
      runId: run.runId,
      toolCallId: "tool_call_test_artifact",
      operation: "artifact",
      path: "artifacts/summary.md",
      decision: "allow",
      reason: "test_workspace_artifact_evidence",
      afterHash: artifactHash,
      artifactId: "artifact_tool_call_test_artifact",
      artifactDisplayName: "Summary report",
      artifactKind: "document",
      artifactMediaType: "text/markdown",
      artifactSizeBytes: Buffer.byteLength(artifactContent),
      artifactRevision: 1,
      createdAt: new Date().toISOString()
    });

    const workspaceOperationsResponse = await app.inject({ method: "GET", url: `/waggle/v1/dev/runs/${run.runId}/workspace-operations` });
    assert.equal(workspaceOperationsResponse.statusCode, 200);
    assert.equal(workspaceOperationsResponse.json().operations.length, 3);
    assert.deepEqual(workspaceOperationsResponse.json().diff.changedFiles, ["README.md"]);

    const traceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${run.runId}/trace` });
    assert.equal(traceResponse.statusCode, 200);
    assert.deepEqual(traceResponse.json().events.map((event) => event.type), [
      "run.created",
      "run.session_resolved",
      "run.workspace_view_created",
      "run.package_loaded",
      "provider_surface_resolved",
      "run.permission_boundary_compiled",
      "run.context_packed",
      "run.worker_scheduled"
    ]);

    const evidenceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${run.runId}/evidence` });
    assert.equal(evidenceResponse.statusCode, 200);
    assert.equal(evidenceResponse.json().run.runId, run.runId);
    assert.equal(evidenceResponse.json().redaction.secretsIncluded, false);
    assert.equal("workspaceId" in evidenceResponse.json().run, false);
    assert.equal(evidenceResponse.json().workspace.workspaceId, internalWorkspace.id);
    assert.equal(evidenceResponse.json().workspaceOperations.length, 3);
    assert.equal(evidenceResponse.json().artifacts.length, 1);
    assert.equal(evidenceResponse.json().artifacts[0].path, "artifacts/summary.md");
    assert.equal(evidenceResponse.json().artifacts[0].contentHash, artifactHash);
    assert.deepEqual(evidenceResponse.json().diff.changedFiles, ["README.md"]);

    const projectArtifactsResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts` });
    assert.equal(projectArtifactsResponse.statusCode, 200);
    assert.equal(projectArtifactsResponse.json().projectId, project.projectId);
    assert.equal(projectArtifactsResponse.json().artifacts.length, 1);
    assert.equal(projectArtifactsResponse.json().artifacts[0].path, "artifacts/summary.md");
    assert.equal(projectArtifactsResponse.json().artifacts[0].displayName, "Summary report");
    assert.equal(projectArtifactsResponse.json().artifacts[0].kind, "document");
    assert.equal(projectArtifactsResponse.json().artifacts[0].mediaType, "text/markdown");
    assert.equal(projectArtifactsResponse.json().artifacts[0].status, "available");
    assert.equal(projectArtifactsResponse.json().artifacts[0].preview.mode, "safe_text");
    assert.equal(projectArtifactsResponse.json().artifacts[0].download.available, true);
    assert.equal(projectArtifactsResponse.json().artifacts[0].revision, 1);
    assert.equal(projectArtifactsResponse.json().artifacts[0].provenance.runSummary.status, "worker_scheduled");
    assert.equal(projectArtifactsResponse.json().artifacts[0].provenance.evidenceRef.artifactId, "artifact_tool_call_test_artifact");
    assert.equal(projectArtifactsResponse.json().artifacts[0].packageRef.id, "sample.assistant");
    assert.equal(projectArtifactsResponse.json().truncated, false);
    assert.equal("workspaceId" in projectArtifactsResponse.json().artifacts[0], false);

    const missingArtifactActor = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_artifact/content` });
    assert.equal(missingArtifactActor.statusCode, 400);
    assert.equal(missingArtifactActor.json().error, "invalid_artifact_request");
    const wrongArtifactActor = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_artifact/content?actorRef=user%3Aother` });
    assert.equal(wrongArtifactActor.statusCode, 403);
    assert.equal(wrongArtifactActor.json().error, "denied");
    const artifactPreview = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_artifact/content?actorRef=user%3Ayong&purpose=preview&maxBytes=10` });
    assert.equal(artifactPreview.statusCode, 200);
    assert.equal(Buffer.from(artifactPreview.json().content, "base64").toString("utf8"), artifactContent.slice(0, 10));
    assert.equal(artifactPreview.json().range.offset, 0);
    assert.equal(artifactPreview.json().range.length, 10);
    assert.equal(artifactPreview.json().range.truncated, true);
    assert.equal(artifactPreview.json().range.nextOffset, 10);
    assert.equal(artifactPreview.json().contentDisposition.type, "inline");
    assert.equal(artifactPreview.json().security.rendering, "text_only");
    assert.equal(artifactPreview.headers["x-content-type-options"], "nosniff");
    assert.match(artifactPreview.headers["content-security-policy"], /default-src 'none'/u);
    const artifactDownload = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_artifact/content?actorRef=user%3Ayong&purpose=download&offset=10&maxBytes=8` });
    assert.equal(artifactDownload.statusCode, 200);
    assert.equal(artifactDownload.json().range.offset, 10);
    assert.equal(artifactDownload.json().contentDisposition.type, "attachment");
    assert.equal(artifactDownload.json().security.rendering, "download_only");
    const oversizedArtifactChunk = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_artifact/content?actorRef=user%3Ayong&purpose=download&maxBytes=4194305` });
    assert.equal(oversizedArtifactChunk.statusCode, 413);
    assert.equal(oversizedArtifactChunk.json().error, "artifact_content_too_large");

    const activeContent = "<html><script>globalThis.pwned=true</script><img src=https://example.test/x></html>";
    const activeContentHash = `sha256:${createHash("sha256").update(activeContent).digest("hex")}`;
    writeFileSync(join(workspaceViewResponse.json().workspaceView.artifactDir, "active.html"), activeContent, "utf8");
    await services.storage.repositories.workspaceFileOperations.create({
      id: `wfo_${run.runId}_test_active_artifact`,
      projectId: project.projectId,
      workspaceId: internalWorkspace.id,
      runId: run.runId,
      toolCallId: "tool_call_test_active_artifact",
      operation: "artifact",
      path: "active.html",
      decision: "allow",
      reason: "test_active_artifact_policy",
      afterHash: activeContentHash,
      artifactId: "artifact_tool_call_test_active_artifact",
      artifactDisplayName: "Active report",
      artifactKind: "document",
      artifactMediaType: "text/html",
      artifactSizeBytes: Buffer.byteLength(activeContent),
      artifactRevision: 1,
      createdAt: "2099-01-01T00:00:00.000Z"
    });
    const firstArtifactPage = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts?actorRef=user%3Ayong&limit=1` });
    assert.equal(firstArtifactPage.statusCode, 200);
    assert.equal(firstArtifactPage.json().artifacts[0].artifactId, "artifact_tool_call_test_active_artifact");
    assert.equal(firstArtifactPage.json().artifacts[0].preview.mode, "download_only");
    assert.equal(firstArtifactPage.json().truncated, true);
    const secondArtifactPage = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts?actorRef=user%3Ayong&limit=1&cursor=${encodeURIComponent(firstArtifactPage.json().nextCursor)}` });
    assert.equal(secondArtifactPage.statusCode, 200);
    assert.equal(secondArtifactPage.json().artifacts[0].artifactId, "artifact_tool_call_test_artifact");
    assert.equal(secondArtifactPage.json().truncated, false);
    const mismatchedArtifactCursor = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts?actorRef=user%3Aother&limit=1&cursor=${encodeURIComponent(firstArtifactPage.json().nextCursor)}` });
    assert.equal(mismatchedArtifactCursor.statusCode, 403);
    const activePreview = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_active_artifact/content?actorRef=user%3Ayong&purpose=preview` });
    assert.equal(activePreview.statusCode, 415);
    assert.equal(activePreview.json().error, "artifact_preview_unsupported");
    assert.equal(JSON.stringify(activePreview.json()).includes("pwned"), false);
    const activeDownload = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_active_artifact/content?actorRef=user%3Ayong&purpose=download` });
    assert.equal(activeDownload.statusCode, 200);
    assert.equal(activeDownload.json().contentDisposition.type, "attachment");
    assert.equal(activeDownload.json().security.activeContent, "blocked");
    const missingArtifact = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_missing/content?actorRef=user%3Ayong&purpose=download` });
    assert.equal(missingArtifact.statusCode, 404);
    assert.equal(missingArtifact.json().error, "artifact_not_found");

    writeFileSync(join(artifactDirectory, "summary.md"), "changed after creation", "utf8");
    const changedArtifact = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_artifact/content?actorRef=user%3Ayong&purpose=download` });
    assert.equal(changedArtifact.statusCode, 409);
    assert.equal(changedArtifact.json().error, "artifact_content_changed");

    const repeatedRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/runs`,
      payload: {
        agentPackageId: "sample.assistant",
        actorRef: "user:yong",
        input: { task: "Summarize this project" },
        idempotencyKey: "project-run-001"
      }
    });
    assert.equal(repeatedRunResponse.statusCode, 201);
    assert.equal(repeatedRunResponse.json().runId, run.runId);
    assert.equal("workspace" in repeatedRunResponse.json(), false);

    const conflictingRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/runs`,
      payload: {
        agentPackageId: "sample.assistant",
        actorRef: "user:yong",
        input: { task: "Different project task" },
        idempotencyKey: "project-run-001"
      }
    });
    assert.equal(conflictingRunResponse.statusCode, 409);
    assert.equal(conflictingRunResponse.json().error, "idempotency_conflict");

    const directRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/runs",
      payload: {
        projectId: project.projectId,
        agentPackageId: "sample.assistant",
        actorRef: "user:yong",
        input: { task: "Run by projectId" },
        idempotencyKey: "project-run-direct-001"
      }
    });
    assert.equal(directRunResponse.statusCode, 201);
    assert.equal(directRunResponse.json().projectId, project.projectId);
    assert.equal("workspaceId" in directRunResponse.json(), false);

    const directExternalRefRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/runs",
      payload: {
        project: {
          displayName: "Honeydo externalRef direct run",
          externalRef: "honeydo:user:yong:default",
          external: { provider: "honeydo", tenantRef: "honeydo-user-yong", projectRef: "default" },
          templateId: "desktop-default",
          filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, accessMode: "staged_write", shellMode: "ask" }
        },
        agentPackageId: "sample.assistant",
        actorRef: "user:yong",
        input: { task: "Run by externalRef" },
        idempotencyKey: "project-run-direct-external-001"
      }
    });
    assert.equal(directExternalRefRunResponse.statusCode, 201);
    assert.equal(directExternalRefRunResponse.json().projectId, project.projectId);
    assert.equal("workspace" in directExternalRefRunResponse.json(), false);

    const projectSessionResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${project.projectId}/sessions`, payload: { agentPackageId: "sample.assistant", actorRef: "user:yong" } });
    assert.equal(projectSessionResponse.statusCode, 201);
    assert.equal(projectSessionResponse.json().session.projectId, project.projectId);
    assert.equal("workspaceId" in projectSessionResponse.json().session, false);

    const readProjectSessionResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/sessions/${projectSessionResponse.json().session.id}` });
    assert.equal(readProjectSessionResponse.statusCode, 200);
    assert.equal(readProjectSessionResponse.json().session.id, projectSessionResponse.json().session.id);
    assert.equal("workspaceId" in readProjectSessionResponse.json().session, false);

    const projectSessionRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/sessions/${projectSessionResponse.json().session.id}/runs`, payload: { input: { message: "run from project session route" } } });
    assert.equal(projectSessionRunResponse.statusCode, 201);
    const projectSessionRunEvidenceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${projectSessionRunResponse.json().id}/evidence` });
    assert.equal(projectSessionRunEvidenceResponse.statusCode, 200);
    assert.match(projectSessionRunEvidenceResponse.json().workspace.workspaceViewId, /^rwv_/);
    assert.ok(projectSessionRunEvidenceResponse.json().trace.some((event) => event.type === "run.workspace_view_created"));

    const listProjectSessionsResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/sessions` });
    assert.equal(listProjectSessionsResponse.statusCode, 200);
    assert.equal(listProjectSessionsResponse.json().projectId, project.projectId);
    assert.ok(listProjectSessionsResponse.json().sessions.some((session) => session.id === projectSessionResponse.json().session.id));
    assert.equal(listProjectSessionsResponse.json().sessions.every((session) => !("workspaceId" in session)), true);

    const archiveProjectSessionResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${project.projectId}/sessions/${projectSessionResponse.json().session.id}/archive` });
    assert.equal(archiveProjectSessionResponse.statusCode, 200);
    assert.equal(archiveProjectSessionResponse.json().session.status, "archived");
    assert.equal("closedAt" in archiveProjectSessionResponse.json().session, false);

    const listActiveProjectSessionsResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/sessions` });
    assert.equal(listActiveProjectSessionsResponse.statusCode, 200);
    assert.equal(listActiveProjectSessionsResponse.json().sessions.some((session) => session.id === projectSessionResponse.json().session.id), false);

    const listArchivedProjectSessionsResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/sessions?includeArchived=true` });
    assert.equal(listArchivedProjectSessionsResponse.statusCode, 200);
    assert.ok(listArchivedProjectSessionsResponse.json().sessions.some((session) => session.id === projectSessionResponse.json().session.id && session.status === "archived"));

    const closeProjectSessionResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${project.projectId}/sessions/${projectSessionResponse.json().session.id}/close` });
    assert.equal(closeProjectSessionResponse.statusCode, 200);
    assert.equal(closeProjectSessionResponse.json().session.status, "archived");

    const archivedProjectRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/sessions/${projectSessionResponse.json().session.id}/runs`,
      payload: { input: { message: "should not run in archived project session" } }
    });
    assert.equal(archivedProjectRunResponse.statusCode, 409);
    assert.equal(archivedProjectRunResponse.json().error, "session_archived");

    const archiveProjectResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${project.projectId}/archive` });
    assert.equal(archiveProjectResponse.statusCode, 200);
    assert.equal(archiveProjectResponse.json().project.status, "archived");
    const archivedProjectWorkspace = await app.inject({ method: "GET", url: `/waggle/v1/dev/projects/${project.projectId}/workspace` });
    assert.ok(archivedProjectWorkspace.json().workspaces.length > 0);
    assert.ok(archivedProjectWorkspace.json().workspaces.every((workspace) => workspace.status === "archived"));
    const archivedProjectFilesystem = await app.inject({ method: "GET", url: `/waggle/v1/dev/projects/${project.projectId}/filesystem` });
    assert.ok(archivedProjectFilesystem.json().filesystemBindings.every((binding) => binding.status === "disabled"));
    const archivedArtifacts = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts` });
    assert.equal(archivedArtifacts.statusCode, 410);
    assert.equal(archivedArtifacts.json().error, "artifact_gone");
    const archivedArtifactContent = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/artifacts/artifact_tool_call_test_active_artifact/content?actorRef=user%3Ayong&purpose=download` });
    assert.equal(archivedArtifactContent.statusCode, 410);
    assert.equal(archivedArtifactContent.json().error, "artifact_gone");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane exposes bounded governed Project file tree and content APIs", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-project-files-"));
  mkdirSync(join(tempDir, "src"), { recursive: true });
  writeFileSync(join(tempDir, "README.md"), "line one\nline two\nline three\n", "utf8");
  writeFileSync(join(tempDir, "src", "alpha.ts"), "export const alpha = 1;\n", "utf8");
  writeFileSync(join(tempDir, "src", "beta.ts"), "export const beta = 2;\n", "utf8");
  writeFileSync(join(tempDir, ".env"), "SECRET_VALUE=must-not-leak\n", "utf8");
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.files.db")
  });
  const { app } = await createControlPlaneApp({ config });
  try {
    const projectResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: { displayName: "Governed files", templateId: "desktop-default", filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, accessMode: "staged_write", shellMode: "ask" } }
    });
    assert.equal(projectResponse.statusCode, 201);
    const projectId = projectResponse.json().project.projectId;
    const sessionResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/sessions`, payload: { agentPackageId: "sample.assistant", actorRef: "user:files" } });
    assert.equal(sessionResponse.statusCode, 201);
    const sessionId = sessionResponse.json().session.sessionId;

    const missingActor = await app.inject({ method: "GET", url: `/waggle/v1/projects/${projectId}/files` });
    assert.equal(missingActor.statusCode, 400);
    assert.equal(missingActor.json().error, "actor_ref_required");
    const wrongActor = await app.inject({ method: "GET", url: `/waggle/v1/projects/${projectId}/files?actorRef=user%3Aother` });
    assert.equal(wrongActor.statusCode, 403);
    assert.equal(wrongActor.json().error, "denied");

    const firstPage = await app.inject({ method: "GET", url: `/waggle/v1/projects/${projectId}/files?actorRef=user%3Afiles&path=.&depth=2&limit=2` });
    assert.equal(firstPage.statusCode, 200);
    assert.equal(firstPage.json().entries.length, 2);
    assert.equal(firstPage.json().truncated, true);
    assert.equal(firstPage.json().entries.some((entry) => entry.path === ".env"), false);
    const secondPage = await app.inject({ method: "GET", url: `/waggle/v1/projects/${projectId}/files?actorRef=user%3Afiles&path=.&depth=2&limit=2&cursor=${encodeURIComponent(firstPage.json().nextCursor)}` });
    assert.equal(secondPage.statusCode, 200);
    assert.equal(new Set([...firstPage.json().entries, ...secondPage.json().entries].map((entry) => entry.path)).size, firstPage.json().entries.length + secondPage.json().entries.length);

    const content = await app.inject({ method: "GET", url: `/waggle/v1/projects/${projectId}/files/content?actorRef=user%3Afiles&path=README.md&startLine=2&endLine=3` });
    assert.equal(content.statusCode, 200);
    assert.equal(content.json().content, "line two\nline three");
    assert.equal(content.json().startLine, 2);
    assert.equal(content.json().endLine, 3);
    assert.match(content.json().contentHash, /^sha256:/u);

    const secret = await app.inject({ method: "GET", url: `/waggle/v1/projects/${projectId}/files/content?actorRef=user%3Afiles&path=.env` });
    assert.equal(secret.statusCode, 403);
    assert.equal(secret.json().error, "secret_redacted");
    assert.equal(JSON.stringify(secret.json()).includes("must-not-leak"), false);
    const escaped = await app.inject({ method: "GET", url: `/waggle/v1/projects/${projectId}/files/content?actorRef=user%3Afiles&path=..%2Foutside.txt` });
    assert.equal(escaped.statusCode, 403);
    assert.equal(escaped.json().error, "denied");
    const missing = await app.inject({ method: "GET", url: `/waggle/v1/projects/${projectId}/files/content?actorRef=user%3Afiles&path=missing.txt` });
    assert.equal(missing.statusCode, 404);
    assert.equal(missing.json().error, "not_found");

    const runResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { sessionId, agentPackageId: "sample.assistant", actorRef: "user:files", input: { message: "persist before execution" } } });
    assert.equal(runResponse.statusCode, 201);
    const messagesResponse = await app.inject({ method: "GET", url: `/waggle/v1/sessions/${sessionId}/messages` });
    assert.equal(messagesResponse.statusCode, 200);
    assert.ok(messagesResponse.json().messages.some((message) => message.content === "persist before execution" && message.metadata.runId === runResponse.json().runId));
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Project list exposes binding-derived workspace summaries without Product Mode path leakage", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-project-summary-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });
  const { app, services } = await createControlPlaneApp({ config });
  try {
    const localResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: {
        displayName: "Same Name",
        templateId: "desktop-default",
        filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, displayPath: "E:\\safe\\local-project", containerPath: "/internal/local", accessMode: "staged_write", shellMode: "ask" }
      }
    });
    assert.equal(localResponse.statusCode, 201);
    assert.deepEqual(localResponse.json().project.workspaceSummary, { classification: "local_folder", displayPath: "E:\\safe\\local-project" });

    const managedResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: { displayName: "Same Name", templateId: "desktop-default" }
    });
    assert.equal(managedResponse.statusCode, 201);
    assert.deepEqual(managedResponse.json().project.workspaceSummary, { classification: "managed_workspace" });

    const productSecretPath = "E:\\secret-product-host\\must-not-leak";
    const productResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: {
        displayName: "Product Project",
        templateId: "product-provider-default",
        metadata: { createdFromTemplate: "desktop-default", labels: ["local-filesystem"] },
        filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, displayPath: productSecretPath, containerPath: "/internal/product-secret", accessMode: "staged_write", shellMode: "deny" }
      }
    });
    assert.equal(productResponse.statusCode, 201);
    assert.equal(productResponse.json().project.metadata.createdFromTemplate, "product-provider-default");
    assert.deepEqual(productResponse.json().project.workspaceSummary, { classification: "product_workspace" });
    const productPatchResponse = await app.inject({
      method: "PATCH",
      url: `/waggle/v1/projects/${productResponse.json().project.projectId}`,
      payload: { metadata: { createdFromTemplate: "desktop-default", labels: ["still-product"] } }
    });
    assert.equal(productPatchResponse.statusCode, 200);
    assert.equal(productPatchResponse.json().project.metadata.createdFromTemplate, "product-provider-default");
    assert.deepEqual(productPatchResponse.json().project.workspaceSummary, { classification: "product_workspace" });

    const unavailableResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: { displayName: "Unavailable Project", templateId: "desktop-default" }
    });
    assert.equal(unavailableResponse.statusCode, 201);
    const unavailableProjectId = unavailableResponse.json().project.projectId;
    const unavailableBinding = await services.projects.activeFilesystemBinding(unavailableProjectId);
    assert.ok(unavailableBinding);
    await services.storage.repositories.filesystemBindings.upsert({ ...unavailableBinding, status: "disabled", updatedAt: new Date().toISOString() });

    const listResponse = await app.inject({ method: "GET", url: "/waggle/v1/projects" });
    assert.equal(listResponse.statusCode, 200);
    const projects = listResponse.json().projects;
    const local = projects.find((project) => project.projectId === localResponse.json().project.projectId);
    const managed = projects.find((project) => project.projectId === managedResponse.json().project.projectId);
    const product = projects.find((project) => project.projectId === productResponse.json().project.projectId);
    const unavailable = projects.find((project) => project.projectId === unavailableProjectId);
    assert.deepEqual(local.workspaceSummary, { classification: "local_folder", displayPath: "E:\\safe\\local-project" });
    assert.deepEqual(managed.workspaceSummary, { classification: "managed_workspace" });
    assert.notDeepEqual(local.workspaceSummary, managed.workspaceSummary);
    assert.deepEqual(product.workspaceSummary, { classification: "product_workspace" });
    assert.deepEqual(unavailable.workspaceSummary, { classification: "unavailable" });
    for (const summary of projects.map((project) => project.workspaceSummary)) {
      assert.equal("rootRef" in summary, false);
      assert.equal("canonicalRoot" in summary, false);
      assert.equal("containerPath" in summary, false);
      assert.equal("stateRootRef" in summary, false);
      assert.equal("secretPolicyRef" in summary, false);
      assert.equal("retentionPolicyRef" in summary, false);
    }
    assert.equal(JSON.stringify(product).includes(productSecretPath), false);
    assert.equal(JSON.stringify(product).includes("/internal/product-secret"), false);

    const productFilesystem = await app.inject({ method: "GET", url: `/waggle/v1/projects/${product.projectId}/filesystem` });
    assert.equal(productFilesystem.statusCode, 200);
    assert.equal(productFilesystem.json().filesystem.displayPath, productSecretPath);
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane creates Docker managed project workspace by project name", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-managed-workspace-"));
  const previousRuntimePlacement = process.env.WAGGLE_RUNTIME_PLACEMENT;
  process.env.WAGGLE_RUNTIME_PLACEMENT = "docker";
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "developer-lite",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db"),
    WAGGLE_WORKSPACE_PARENT: join(tempDir, "workspaces")
  });
  const { app } = await createControlPlaneApp({ config });
  try {
    const createProjectResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: { displayName: "Managed Docker Project", templateId: "product-provider-default" }
    });
    assert.equal(createProjectResponse.statusCode, 201);
    const project = createProjectResponse.json().project;

    const filesystemResponse = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/filesystem` });
    assert.equal(filesystemResponse.statusCode, 200);
    assert.equal(filesystemResponse.json().filesystem.driver, "managed_workspace");
    assert.equal(filesystemResponse.json().filesystem.placement, "docker_managed");

    const workspaceResponse = await app.inject({ method: "GET", url: `/waggle/internal/v1/projects/${project.projectId}/workspaces` });
    assert.equal(workspaceResponse.statusCode, 200);
    const workspace = workspaceResponse.json().workspaces[0];
    assert.equal(workspace.backend, "local_fs");
    assert.match(workspace.rootPath, /workspaces[/\\]projects[/\\]prj_.*[/\\]root/u);
    assert.match(workspace.stateRoot, /workspaces[/\\]projects[/\\]prj_.*[/\\]state/u);
    assert.equal(existsSync(workspace.rootPath), true);
    assert.equal(existsSync(workspace.stateRoot), true);
  } finally {
    await app.close();
    if (previousRuntimePlacement === undefined) delete process.env.WAGGLE_RUNTIME_PLACEMENT;
    else process.env.WAGGLE_RUNTIME_PLACEMENT = previousRuntimePlacement;
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane rejects Docker process_local host paths that are not mounted", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-docker-host-path-"));
  const previousRuntimePlacement = process.env.WAGGLE_RUNTIME_PLACEMENT;
  process.env.WAGGLE_RUNTIME_PLACEMENT = "docker";
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "developer-lite",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db"),
    WAGGLE_WORKSPACE_PARENT: join(tempDir, "workspaces")
  });
  const { app } = await createControlPlaneApp({ config });
  try {
    const createProjectResponse = await app.inject({ method: "POST", url: "/waggle/v1/projects", payload: { displayName: "Docker Host Path Project" } });
    assert.equal(createProjectResponse.statusCode, 201);
    const project = createProjectResponse.json().project;

    const bindResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/filesystem/bind`,
      payload: { driver: "process_local", rootRef: "E:\\repo", accessMode: "staged_write" }
    });
    assert.equal(bindResponse.statusCode, 400);
    assert.equal(bindResponse.json().verification.checks[0].code, "HOST_PATH_NOT_ACCESSIBLE_FROM_CONTAINER");
  } finally {
    await app.close();
    if (previousRuntimePlacement === undefined) delete process.env.WAGGLE_RUNTIME_PLACEMENT;
    else process.env.WAGGLE_RUNTIME_PLACEMENT = previousRuntimePlacement;
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane creates a project, auto-creates a session, executes a multi-step tool task, and verifies the result", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-complex-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });
  const baseServices = await createControlPlaneServices(config);
  const services = {
    ...baseServices,
    runExecutions: new LocalRunExecutionService(baseServices.storage.repositories, {
      runtimeAdapter: complexToolRuntimeAdapter,
      productToolProvider: complexChecklistToolProvider,
      defaultModel: localFauxModel
    })
  };
  const { app } = await createControlPlaneApp({ config, services });
  try {
    const createProjectResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: {
        displayName: "Complex Tool Smoke Project",
        externalRef: "test:complex-tool-smoke:project",
        external: { provider: "test", tenantRef: "complex-tool-smoke", projectRef: "default" },
        templateId: "desktop-default",
        filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, accessMode: "staged_write", shellMode: "ask" }
      }
    });
    assert.equal(createProjectResponse.statusCode, 201);
    const project = createProjectResponse.json().project;
    assert.match(project.projectId, /^prj_/u);

    const sessionsBeforeRun = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/sessions` });
    assert.equal(sessionsBeforeRun.statusCode, 200);
    assert.equal(sessionsBeforeRun.json().sessions.length, 0);

    const message = "Use tools to complete three steps: 1) read the complex onboarding checklist; 2) summarize the finding; 3) recommend the next owner action. Return COMPLEX_TOOL_SMOKE_OK.";
    const createRunResponse = await app.inject({
      method: "POST",
      url: `/waggle/v1/projects/${project.projectId}/runs`,
      payload: {
        agentPackageId: "sample.assistant",
        actorRef: "user:complex-tool-smoke",
        input: { message },
        idempotencyKey: "complex-tool-smoke-001"
      }
    });
    assert.equal(createRunResponse.statusCode, 201);
    const createdRun = createRunResponse.json();
    assert.equal(createdRun.projectId, project.projectId);
    assert.equal(createdRun.agentPackageId, "sample.assistant");
    assert.equal(createdRun.status, "worker_scheduled");

    const sessionsAfterRun = await app.inject({ method: "GET", url: `/waggle/v1/projects/${project.projectId}/sessions` });
    assert.equal(sessionsAfterRun.statusCode, 200);
    assert.equal(sessionsAfterRun.json().sessions.length, 1);
    assert.equal(sessionsAfterRun.json().sessions[0].actorUserId, "user:complex-tool-smoke");
    assert.equal(sessionsAfterRun.json().sessions[0].projectId, project.projectId);
    assert.equal(sessionsAfterRun.json().sessions[0].packageRef.id, "sample.assistant");

    const executeResponse = await app.inject({ method: "POST", url: `/waggle/v1/runs/${createdRun.runId}/execute`, payload: { workerId: "worker_complex_tool_smoke", poolId: "pool_complex_tool_smoke" } });
    assert.equal(executeResponse.statusCode, 200);
    assert.equal(executeResponse.json().run.status, "succeeded");
    assert.equal(executeResponse.json().runtimeResult.status, "completed");
    assert.match(executeResponse.json().run.resultSummary.finalText, /COMPLEX_TOOL_SMOKE_OK/u);
    assert.match(executeResponse.json().run.resultSummary.finalText, /environment access and first task are ready/u);
    assert.match(executeResponse.json().run.resultSummary.finalText, /send the setup confirmation/u);

    const runResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${createdRun.runId}` });
    assert.equal(runResponse.statusCode, 200);
    assert.equal(runResponse.json().status, "succeeded");
    assert.match(runResponse.json().resultSummary.finalText, /COMPLEX_TOOL_SMOKE_OK/u);

    const toolCallsResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${createdRun.runId}/tool-calls` });
    assert.equal(toolCallsResponse.statusCode, 200);
    assert.equal(toolCallsResponse.json().toolCalls.length, 1);
    const [toolCall] = toolCallsResponse.json().toolCalls;
    assert.equal(toolCall.toolName, "sample.read");
    assert.equal(toolCall.status, "executed");
    assert.equal("input" in toolCall, false);
    assert.equal("output" in toolCall, false);
    assert.equal(toolCall.publicView.toolCallId, toolCall.id);

    const permissionsResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${createdRun.runId}/permission-decisions` });
    assert.equal(permissionsResponse.statusCode, 200);
    assert.equal(permissionsResponse.json().decisions.length, 1);
    assert.equal(permissionsResponse.json().decisions[0].decision, "allow");
    assert.equal(permissionsResponse.json().decisions[0].toolCallId, toolCall.id);

    const traceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${createdRun.runId}/trace` });
    assert.equal(traceResponse.statusCode, 200);
    const traceTypes = traceResponse.json().events.map((event) => event.type);
    assert.ok(traceTypes.includes("run.session_resolved"));
    assert.ok(traceTypes.includes("tool.call.started"));
    assert.ok(traceTypes.includes("tool.call.completed"));
    assert.equal(traceTypes.at(-1), "run.succeeded");

    const evidenceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${createdRun.runId}/evidence` });
    assert.equal(evidenceResponse.statusCode, 200);
    assert.equal(evidenceResponse.json().run.status, "succeeded");
    assert.equal(evidenceResponse.json().toolCalls.length, 1);
    assert.equal(evidenceResponse.json().redaction.secretsIncluded, false);
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane pauses and resumes the same Run for shell confirmation", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-shell-confirmation-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });
  const baseServices = await createControlPlaneServices(config);
  const shellPackage = {
    ...samplePackageManifest,
    packageId: "test.shell-confirmation",
    id: "test.shell-confirmation",
    displayName: "Shell Confirmation Test",
    agents: samplePackageManifest.agents.map((agent) => ({ ...agent, policyOverlay: { ...agent.policyOverlay, allowedTools: [...agent.policyOverlay.allowedTools, "shell.exec"] } })),
    toolManifest: { ...samplePackageManifest.toolManifest, allowedTools: [...samplePackageManifest.toolManifest.allowedTools, "shell.exec"] },
    tools: [...samplePackageManifest.tools, { name: "shell.exec", required: false, decision: "allow", reason: "Workspace Shell Policy remains authoritative" }],
    policy: { ...samplePackageManifest.policy, rules: [...samplePackageManifest.policy.rules, { match: { tool: "shell.exec" }, decision: "allow", reason: "Workspace Shell Policy remains authoritative" }], deniedTools: samplePackageManifest.policy.deniedTools.filter((pattern) => pattern !== "shell.*") }
  };
  await baseServices.storage.repositories.agentPackages.upsert(shellPackage);
  const services = { ...baseServices, runExecutions: new LocalRunExecutionService(baseServices.storage.repositories, { runtimeAdapter: shellConfirmationRuntimeAdapter, defaultModel: localFauxModel }) };
  const { app } = await createControlPlaneApp({ config, services });
  try {
    const createProjectResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: { displayName: "Shell Confirmation Project", externalRef: "test:shell-confirmation", external: { provider: "test", tenantRef: "shell-confirmation", projectRef: "default" }, templateId: "desktop-default", filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, accessMode: "staged_write", shellMode: "ask" } }
    });
    assert.equal(createProjectResponse.statusCode, 201);
    const projectId = createProjectResponse.json().project.projectId;
    const createRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: shellPackage.packageId, actorRef: "user:shell-confirmation", input: { message: "Run an approved non-inferable shell command." } } });
    assert.equal(createRunResponse.statusCode, 201);
    const runId = createRunResponse.json().runId;

    const execution = app.inject({ method: "POST", url: `/waggle/v1/runs/${runId}/execute`, payload: { workerId: "worker_shell_confirmation", poolId: "pool_shell_confirmation" } });
    const pending = await waitForPendingConfirmation(app, runId);
    assert.equal(pending.kind, "shell_command");
    assert.equal(pending.toolName, "shell.exec");
    assert.equal(pending.commandPreview, "node --version");
    const waitingRunResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}` });
    assert.equal(waitingRunResponse.json().status, "waiting_for_confirmation");

    const decisionResponse = await app.inject({ method: "POST", url: `/waggle/v1/runs/${runId}/confirmations/${pending.id}/decide`, payload: { decision: "approve", decidedBy: "user:shell-confirmation" } });
    assert.equal(decisionResponse.statusCode, 201);
    const executeResponse = await execution;
    assert.equal(executeResponse.statusCode, 200);
    assert.equal(executeResponse.json().run.status, "succeeded");
    assert.match(executeResponse.json().run.resultSummary.finalText, /SHELL_CONFIRMATION_RESUME_OK stdout=v\d+.* exitCode=0/u);

    const eventsResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/events?includeDeveloperEvents=true&limit=500` });
    const events = eventsResponse.json().events;
    const toolCallId = pending.toolCallId;
    assert.equal(events.filter((event) => event.type === "tool.call.started" && event.correlation?.toolCallId === toolCallId).length, 1);
    assert.equal(events.filter((event) => event.type === "tool.call.completed" && event.correlation?.toolCallId === toolCallId).length, 1);
    assert.ok(events.some((event) => event.type === "confirmation.required" && event.correlation?.confirmationId === pending.id));
    assert.ok(events.some((event) => event.type === "confirmation.recorded" && event.correlation?.confirmationId === pending.id));
    assert.ok(events.some((event) => event.type === "confirmation.resolved" && event.correlation?.confirmationId === pending.id));
    const evidenceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/evidence` });
    const toolCall = evidenceResponse.json().toolCalls.find((candidate) => candidate.id === toolCallId);
    assert.equal(toolCall.status, "executed");
    assert.equal(toolCall.publicView.outputPreview.exitCode, 0);
    assert.match(toolCall.publicView.outputPreview.stdoutPreview, /^v\d+/u);
    assert.equal(toolCall.publicView.inputPreview.content, "node --version");
    assert.equal(typeof toolCall.publicView.durationMs, "number");
    assert.equal(toolCall.publicView.actions?.some((action) => action.type === "show_full_output") ?? false, false);
    const serializedEvidence = JSON.stringify(evidenceResponse.json());
    assert.equal(serializedEvidence.includes("node --version"), true);
    const decided = (await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/confirmations` })).json().confirmations.find((candidate) => candidate.id === pending.id);
    assert.equal(decided.status, "decided");
    assert.equal(decided.decision.decision, "confirmed");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane exposes immutable diff content before applying a staged workspace patch", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-diff-review-"));
  writeFileSync(join(tempDir, "README.md"), "original content\n", "utf8");
  const config = loadControlPlaneConfigFromEnv({ WAGGLE_PROFILE: "desktop-local", WAGGLE_STORAGE_DRIVER: "sqlite", WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db") });
  const baseServices = await createControlPlaneServices(config);
  const services = { ...baseServices, runExecutions: new LocalRunExecutionService(baseServices.storage.repositories, { runtimeAdapter: workspacePatchConfirmationRuntimeAdapter, defaultModel: localFauxModel }) };
  const { app } = await createControlPlaneApp({ config, services });
  try {
    const createProjectResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/projects",
      payload: { displayName: "Diff Review Project", externalRef: "test:diff-review", external: { provider: "test", tenantRef: "diff-review", projectRef: "default" }, templateId: "desktop-default", filesystem: { driver: "process_local", placement: "desktop_local", rootRef: tempDir, accessMode: "staged_write", shellMode: "ask" } }
    });
    assert.equal(createProjectResponse.statusCode, 201);
    const projectId = createProjectResponse.json().project.projectId;
    const createRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: "sample.assistant", actorRef: "user:diff-review", input: { message: "APPROVE_CASE prepare a reviewed patch" } } });
    assert.equal(createRunResponse.statusCode, 201);
    const runId = createRunResponse.json().runId;
    const execution = app.inject({ method: "POST", url: `/waggle/v1/runs/${runId}/execute` });
    const pending = await waitForPendingConfirmation(app, runId);
    assert.equal(pending.kind, "file_modification");
    assert.equal(pending.requiredReview, "diff");
    assert.match(pending.diffRef.diffId, /^diff_/u);
    assert.equal(readFileSync(join(tempDir, "README.md"), "utf8"), "original content\n");

    const diffResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/diffs/${pending.diffRef.diffId}` });
    assert.equal(diffResponse.statusCode, 200);
    assert.equal(diffResponse.json().contentAvailable, true);
    assert.equal(diffResponse.json().changedFiles[0].path, "README.md");
    assert.equal(diffResponse.json().changedFiles[0].additions, 1);
    assert.equal(diffResponse.json().changedFiles[0].deletions, 1);
    assert.equal(diffResponse.json().changedFiles[0].contentAvailability, "available");
    const diffFileResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/diffs/${pending.diffRef.diffId}/files/${encodeURIComponent("README.md")}` });
    assert.equal(diffFileResponse.statusCode, 200);
    assert.equal(diffFileResponse.json().file.beforeContent, "original content\n");
    assert.equal(diffFileResponse.json().file.afterContent, "reviewed content\n");
    assert.match(diffFileResponse.json().file.beforeHash, /^sha256:/u);
    assert.match(diffFileResponse.json().file.afterHash, /^sha256:/u);

    const approveResponse = await app.inject({ method: "POST", url: `/waggle/v1/runs/${runId}/confirmations/${pending.id}/decide`, payload: { decision: "approve", decidedBy: "user:diff-review" } });
    assert.equal(approveResponse.statusCode, 201);
    const executeResponse = await execution;
    assert.equal(executeResponse.statusCode, 200);
    assert.equal(executeResponse.json().run.status, "succeeded");
    assert.equal(readFileSync(join(tempDir, "README.md"), "utf8"), "reviewed content\n");
    const replayedDiffFileResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/diffs/${pending.diffRef.diffId}/files/${encodeURIComponent("README.md")}` });
    assert.deepEqual(replayedDiffFileResponse.json(), diffFileResponse.json());
    const events = (await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/events?includeDeveloperEvents=true&limit=500` })).json().events;
    assert.equal(events.filter((event) => event.type === "diff.created" && event.correlation?.diffId === pending.diffRef.diffId).length, 1);
    const evidence = (await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/evidence` })).json();
    assert.equal(evidence.diffSnapshots[0].diffId, pending.diffRef.diffId);
    assert.equal(evidence.diffSnapshots[0].snapshotHash, diffResponse.json().snapshotHash);

    await baseServices.storage.repositories.workspaceDiffSnapshots.create({
      id: "diff_binary_unavailable_http_1",
      diffId: "diff_binary_unavailable_http_1",
      projectId,
      workspaceId: evidence.workspace.workspaceId,
      runId,
      toolCallId: "tool_call_binary_unavailable_http_1",
      workspaceOperationId: "wfo_binary_unavailable_http_1",
      operation: "patch",
      files: [{ path: "binary.dat", status: "modified", additions: 0, deletions: 0, beforeExists: true, afterExists: true, beforeHash: "sha256:before", contentAvailability: "binary_unavailable", redacted: false, binary: true, truncated: false, unavailableReason: "binary_diff_unavailable" }],
      additions: 0,
      deletions: 0,
      contentAvailable: false,
      patchHash: "sha256:binary-unavailable",
      createdAt: "2026-07-13T00:00:00.000Z"
    });
    const unavailableDiffResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/diffs/diff_binary_unavailable_http_1` });
    assert.equal(unavailableDiffResponse.statusCode, 200);
    assert.equal(unavailableDiffResponse.json().changedFiles[0].contentAvailability, "binary_unavailable");
    assert.equal(unavailableDiffResponse.json().contentAvailable, false);
    const unavailableFileResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/diffs/diff_binary_unavailable_http_1/files/${encodeURIComponent("binary.dat")}` });
    assert.equal(unavailableFileResponse.statusCode, 200);
    assert.equal(unavailableFileResponse.json().file.binary, true);
    assert.equal("beforeContent" in unavailableFileResponse.json().file, false);
    assert.equal("afterContent" in unavailableFileResponse.json().file, false);
    const traceEvents = await baseServices.storage.repositories.traceEvents.list();
    const nextSequence = traceEvents.filter((event) => event.runId === runId).reduce((maximum, event) => Math.max(maximum, event.sequence), 0) + 1;
    await baseServices.storage.repositories.traceEvents.create({
      id: `trace_${runId}_binary_confirmation`,
      runId,
      sequence: nextSequence,
      timestamp: "2026-07-13T00:00:01.000Z",
      type: "confirmation.required",
      actor: "permission_guard",
      payload: { confirmationId: "confirmation_binary_unavailable_http_1", kind: "file_modification", owner: "waggle", title: "Approve file changes?", reason: "workspace_patch_confirmation_required", riskLevel: "high", toolCallId: "tool_call_binary_unavailable_http_1", diffRef: { diffId: "diff_binary_unavailable_http_1" }, requiredReview: "diff", allowedDecisions: ["approve_once", "deny"] },
      redactionLevel: "partial"
    });
    const unavailableApprovalResponse = await app.inject({ method: "POST", url: `/waggle/v1/runs/${runId}/confirmations/confirmation_binary_unavailable_http_1/decide`, payload: { decision: "approve", decidedBy: "user:diff-review" } });
    assert.equal(unavailableApprovalResponse.statusCode, 409);
    assert.equal(unavailableApprovalResponse.json().errorCode, "DIFF_NOT_READY");
    const missingSecretDiffResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${runId}/diffs/diff_secret_not_persisted` });
    assert.equal(missingSecretDiffResponse.statusCode, 404);

    const denyRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: "sample.assistant", actorRef: "user:diff-review", input: { message: "DENY_CASE prepare but do not apply this patch" } } });
    const denyRunId = denyRunResponse.json().runId;
    const denyExecution = app.inject({ method: "POST", url: `/waggle/v1/runs/${denyRunId}/execute` });
    const denyPending = await waitForPendingConfirmation(app, denyRunId);
    assert.equal(readFileSync(join(tempDir, "README.md"), "utf8"), "reviewed content\n");
    const denyResponse = await app.inject({ method: "POST", url: `/waggle/v1/runs/${denyRunId}/confirmations/${denyPending.id}/decide`, payload: { decision: "deny", decidedBy: "user:diff-review" } });
    assert.equal(denyResponse.statusCode, 201);
    await denyExecution;
    assert.equal(readFileSync(join(tempDir, "README.md"), "utf8"), "reviewed content\n");
    const deniedToolCalls = (await app.inject({ method: "GET", url: `/waggle/v1/runs/${denyRunId}/tool-calls` })).json().toolCalls;
    assert.equal(deniedToolCalls.find((toolCall) => toolCall.toolName === "workspace.patch").status, "denied");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane executes a queued AgentRun through the local runtime closure", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db"),
    WAGGLE_CALLBACK_HMAC_SECRET: "control-plane-callback-secret",
    WAGGLE_DEVELOPER_API_TOKEN: "developer-test-token"
  });
  assert.equal(config.modelGateway.defaultModel.providerId, "zai");
  assert.equal(config.modelGateway.defaultModel.model, "glm-5.2");
  assert.equal(config.modelGateway.defaultModel.baseUrl, "https://open.bigmodel.cn/api/coding/paas/v4");
  assert.deepEqual(config.modelGateway.defaultModel.credentialRef, { kind: "env", ref: "ZAI_API_KEY" });

  const deliveredCallbackCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    deliveredCallbackCalls.push({ url, init, rawBody: init.body, body: JSON.parse(init.body) });
    return { ok: true, status: 200, text: async () => "ok" };
  };
  const { app } = await createControlPlaneApp({ config });
  try {
    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_runtime_http_1",
        productId: "sample-product",
        productSessionId: "product_session_runtime_http_1",
        workspaceId: "workspace_runtime_http_1",
        actorUserId: "user_runtime_http_1",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);

    const createRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_runtime_http_1/runs",
      payload: {
        id: "run_runtime_http_1",
        input: { type: "message", message: "Search local runtime evidence" },
        model: localFauxModel
      }
    });
    assert.equal(createRunResponse.statusCode, 201);
    assert.equal(createRunResponse.json().status, "worker_scheduled");

    const executeResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/runs/run_runtime_http_1/execute",
      payload: { workerId: "worker_runtime_http_1", poolId: "pool_runtime_http_1" }
    });
    assert.equal(executeResponse.statusCode, 200);
    assert.equal(executeResponse.json().run.status, "succeeded");
    assert.equal("workspaceId" in executeResponse.json().run, false);
    assert.equal("workspaceViewId" in executeResponse.json().run, false);
    assert.equal(executeResponse.json().runtimeResult.status, "completed");
    assert.equal(executeResponse.json().queue.status, "completed");
    assert.equal(executeResponse.json().lease.status, "released");

    const readRunResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_runtime_http_1" });
    assert.equal(readRunResponse.statusCode, 200);
    assert.equal(readRunResponse.json().status, "succeeded");
    assert.equal("workspaceId" in readRunResponse.json(), false);
    assert.equal("workspaceViewId" in readRunResponse.json(), false);
    assert.ok(readRunResponse.json().resultSummary.finalText.includes("PI core loop completed run"));

    const traceResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_runtime_http_1/trace" });
    assert.equal(traceResponse.statusCode, 200);
    assert.ok(traceResponse.json().events.some((event) => event.type === "tool.call.completed"));
    assert.equal(traceResponse.json().events.at(-1).type, "run.succeeded");

    const eventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_runtime_http_1/events" });
    const eventTypes = eventsResponse.json().events.map((event) => event.type);
    assert.deepEqual(eventTypes.slice(0, 7), ["run.created", "run.session_resolved", "run.package_loaded", "run.permission_boundary_compiled", "run.context_packed", "run.worker_scheduled", "run.started"]);
    assert.ok(eventTypes.includes("message.delta"));
    assert.ok(eventTypes.includes("message.completed"));
    assert.ok(eventTypes.includes("permission.decision.recorded"));
    assert.ok(eventTypes.includes("tool.call.started"));
    assert.ok(eventTypes.includes("tool.call.completed"));
    assert.equal(eventTypes.at(-1), "run.succeeded");
    const messageEvents = eventsResponse.json().events.filter((event) => event.type === "message.delta" || event.type === "message.completed");
    assert.equal(messageEvents.every((event) => typeof event.payload.messageId === "string" && typeof event.payload.messagePartId === "string"), true);
    assert.equal(messageEvents.every((event) => !("message" in event.payload) && !("partial" in event.payload) && !("arguments" in event.payload) && !("patchText" in event.payload)), true);

    const startedEvent = eventsResponse.json().events.find((event) => event.type === "run.started");
    assert.ok(startedEvent);
    const streamResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_runtime_http_1/events/stream", headers: { "Last-Event-ID": String(startedEvent.sequence) } });
    assert.equal(streamResponse.statusCode, 200);
    assert.match(streamResponse.headers["content-type"], /text\/event-stream/u);
    assert.match(streamResponse.body, /event: message\.delta/u);
    assert.match(streamResponse.body, /"type":"run\.succeeded"/u);
    assert.doesNotMatch(streamResponse.body, /"type":"run\.started"/u);

    const afterSequenceStreamResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/run_runtime_http_1/events/stream?afterSequence=${startedEvent.sequence}` });
    assert.equal(afterSequenceStreamResponse.statusCode, 200);
    assert.match(afterSequenceStreamResponse.body, /"type":"run\.succeeded"/u);
    assert.doesNotMatch(afterSequenceStreamResponse.body, /"type":"run\.started"/u);

    const legacyStreamResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_runtime_http_1/events/stream?eventName=legacy", headers: { "Last-Event-ID": String(startedEvent.sequence) } });
    assert.equal(legacyStreamResponse.statusCode, 200);
    assert.match(legacyStreamResponse.body, /event: run\.event/u);

    const canonicalStreamResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_runtime_http_1/events:stream", headers: { "Last-Event-ID": String(startedEvent.sequence) } });
    assert.equal(canonicalStreamResponse.statusCode, 200);
    assert.match(canonicalStreamResponse.headers["content-type"], /text\/event-stream/u);
    assert.match(canonicalStreamResponse.body, /"type":"run\.succeeded"/u);

    const callbackDeliveriesResponse = await app.inject({ method: "GET", url: "/waggle/v1/callback-deliveries" });
    assert.equal(callbackDeliveriesResponse.statusCode, 200);
    assert.ok(callbackDeliveriesResponse.json().outbox.some((event) => event.aggregateId === "run_runtime_http_1" && event.eventType === "run.succeeded"));
    assert.ok(callbackDeliveriesResponse.json().deliveries.some((delivery) => delivery.runId === "run_runtime_http_1" && delivery.status === "pending"));

    const deliverNextResponse = await app.inject({ method: "POST", url: "/waggle/v1/callback-deliveries/deliver-next" });
    assert.equal(deliverNextResponse.statusCode, 200);
    assert.equal(deliverNextResponse.json().status, "delivered");
    assert.equal(deliveredCallbackCalls.length, 1);
    assert.equal(deliveredCallbackCalls[0].init.headers["x-waggle-delivery-id"], deliverNextResponse.json().deliveryId);
    assert.equal(deliveredCallbackCalls[0].init.headers["x-waggle-event-id"], deliverNextResponse.json().outboxEventId);
    assert.equal(deliveredCallbackCalls[0].init.headers["x-waggle-event-type"], "run.succeeded");
    assert.equal(deliveredCallbackCalls[0].body.kind, "waggle.callback");
    assert.equal(deliveredCallbackCalls[0].body.eventType, "run.succeeded");
    assert.equal(deliveredCallbackCalls[0].body.event.runId, "run_runtime_http_1");
    assert.equal("hmacSecret" in deliveredCallbackCalls[0].body, false);
    assert.equal(deliveredCallbackCalls[0].init.headers["x-waggle-signature"], `sha256=${createHmac("sha256", "control-plane-callback-secret").update(`${deliveredCallbackCalls[0].init.headers["x-waggle-timestamp"]}.${deliveredCallbackCalls[0].rawBody}`).digest("hex")}`);

    const toolCallsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_runtime_http_1/tool-calls" });
    assert.equal(toolCallsResponse.statusCode, 200);
    assert.equal("toolName" in toolCallsResponse.json().toolCalls[0], false);
    assert.equal("toolName" in toolCallsResponse.json().toolCalls[0].publicView, false);
    assert.equal(toolCallsResponse.json().toolCalls[0].status, "executed");
    assert.equal("input" in toolCallsResponse.json().toolCalls[0], false);
    assert.equal("output" in toolCallsResponse.json().toolCalls[0], false);

    const toolCallId = toolCallsResponse.json().toolCalls[0].id;
    const toolCallViewResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/run_runtime_http_1/tool-calls/${toolCallId}` });
    assert.equal(toolCallViewResponse.statusCode, 200);
    assert.equal(toolCallViewResponse.json().toolCallId, toolCallId);
    assert.equal("input" in toolCallViewResponse.json(), false);
    assert.equal("output" in toolCallViewResponse.json(), false);
    const toolOutputResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/run_runtime_http_1/tool-calls/${toolCallId}/output?view=preview` });
    assert.equal(toolOutputResponse.statusCode, 200);
    assert.equal(toolOutputResponse.json().toolCallId, toolCallId);
    const rawPublicOutputResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/run_runtime_http_1/tool-calls/${toolCallId}/output?view=raw` });
    assert.equal(rawPublicOutputResponse.statusCode, 403);
    const unauthenticatedRawDevOutputResponse = await app.inject({ method: "GET", url: `/waggle/v1/dev/runs/run_runtime_http_1/tool-calls/${toolCallId}/raw-output` });
    assert.equal(unauthenticatedRawDevOutputResponse.statusCode, 401);
    const rawDevOutputResponse = await app.inject({ method: "GET", url: `/waggle/v1/dev/runs/run_runtime_http_1/tool-calls/${toolCallId}/raw-output`, headers: { authorization: "Bearer developer-test-token" } });
    assert.equal(rawDevOutputResponse.statusCode, 200);
    assert.equal(rawDevOutputResponse.json().toolCallId, toolCallId);

    const executeAgainResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_runtime_http_1/execute" });
    assert.equal(executeAgainResponse.statusCode, 409);
    assert.equal(executeAgainResponse.json().error, "run_not_schedulable");
  } finally {
    await app.close();
    globalThis.fetch = originalFetch;
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane local RunnerWorker claims and executes next queued run", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app, services } = await createControlPlaneApp({ config });
  try {
    const missingWorkerResponse = await app.inject({ method: "GET", url: "/waggle/v1/workers/worker_poll_http_1" });
    assert.equal(missingWorkerResponse.statusCode, 404);
    assert.equal(missingWorkerResponse.json().error, "worker_not_found");

    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_worker_http_1",
        productId: "sample-product",
        productSessionId: "product_session_worker_http_1",
        workspaceId: "workspace_worker_http_1",
        actorUserId: "user_worker_http_1",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);

    const createRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_worker_http_1/runs",
      payload: {
        id: "run_worker_http_1",
        input: { type: "message", message: "RunnerWorker poll next queued run" },
        model: localFauxModel
      }
    });
    assert.equal(createRunResponse.statusCode, 201);
    assert.equal(createRunResponse.json().status, "worker_scheduled");

    const executeNextResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/workers/worker_poll_http_1/execute-next",
      payload: { poolId: "pool_worker_http_1" }
    });
    assert.equal(executeNextResponse.statusCode, 200);
    assert.equal(executeNextResponse.json().status, "executed");
    assert.equal(executeNextResponse.json().workerId, "worker_poll_http_1");
    assert.equal(executeNextResponse.json().result.run.id, "run_worker_http_1");
    assert.equal(executeNextResponse.json().result.run.status, "succeeded");
    assert.equal("workspaceId" in executeNextResponse.json().result.run, false);
    assert.equal("workspaceViewId" in executeNextResponse.json().result.run, false);
    assert.equal(executeNextResponse.json().result.queue.status, "completed");

    const workerResponse = await app.inject({ method: "GET", url: "/waggle/v1/workers/worker_poll_http_1" });
    assert.equal(workerResponse.statusCode, 200);
    assert.equal(workerResponse.json().heartbeat.status, "healthy");
    assert.deepEqual(workerResponse.json().heartbeat.activeRunIds, []);
    assert.equal(workerResponse.json().heartbeat.capacity.availableSlots, 1);
    assert.equal(workerResponse.json().leases[0].status, "released");

    const workersResponse = await app.inject({ method: "GET", url: "/waggle/v1/workers" });
    assert.equal(workersResponse.statusCode, 200);
    assert.ok(workersResponse.json().workers.some((worker) => worker.workerId === "worker_poll_http_1"));

    const idleResponse = await app.inject({ method: "POST", url: "/waggle/v1/workers/worker_poll_http_1/execute-next" });
    assert.equal(idleResponse.statusCode, 200);
    assert.equal(idleResponse.json().status, "idle");

    const completedQueue = (await services.storage.repositories.runQueue.list()).find((queue) => queue.runId === "run_worker_http_1");
    assert.ok(completedQueue);
    await services.storage.repositories.runQueue.upsert({ ...completedQueue, status: "queued" });

    const unschedulableResponse = await app.inject({ method: "POST", url: "/waggle/v1/workers/worker_poll_http_1/execute-next" });
    assert.equal(unschedulableResponse.statusCode, 409);
    assert.equal(unschedulableResponse.json().error, "run_not_schedulable");
    assert.equal(unschedulableResponse.json().runId, "run_worker_http_1");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane manages ProductIntegration registry records", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app } = await createControlPlaneApp({ config });
  try {
    const manifest = {
      productId: "test-product",
      displayName: "Test Product",
      version: "1.0.0",
      toolProvider: {
        baseUrl: "https://test-product.local/internal/agent-tools",
        auth: "hmac",
        allowedToolNamespaces: ["sample.*"],
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      },
      callback: {
        protocol: "webhook",
        url: "https://test-product.local/internal/waggle-callback",
        auth: "hmac"
      },
      contextProvider: {
        acceptedContextKeys: ["currentRoute"],
        maxContextBytes: 65536,
        redactionPolicy: "product_default"
      },
      confirmationBridge: {
        type: "product_owned",
        requiredForEffects: ["write", "destructive"]
      },
      dataBoundary: {
        businessDatabaseOwner: "product_backend",
        finalBusinessWriteOwner: "product_backend",
        productCredentialVisibility: "tool_proxy_only",
        waggleMayStoreBusinessObjects: false,
        waggleMayStoreSummaries: true,
        waggleMayStoreTracePayloads: "redacted"
      }
    };

    const createResponse = await app.inject({ method: "POST", url: "/waggle/v1/product-integrations", payload: manifest });
    assert.equal(createResponse.statusCode, 201);
    assert.equal(createResponse.json().kind, "ProductIntegrationRegistryRecord");
    assert.equal(createResponse.json().status, "registered");
    assert.equal(createResponse.json().registryVersion, 1);
    assert.equal(createResponse.json().versions[0].reason, "registered");

    const duplicateResponse = await app.inject({ method: "POST", url: "/waggle/v1/product-integrations", payload: manifest });
    assert.equal(duplicateResponse.statusCode, 409);
    assert.equal(duplicateResponse.json().error, "product_integration_already_exists");

    const listResponse = await app.inject({ method: "GET", url: "/waggle/v1/product-integrations" });
    assert.equal(listResponse.statusCode, 200);
    assert.ok(listResponse.json().productIntegrations.some((integration) => integration.productId === "test-product"));

    const readResponse = await app.inject({ method: "GET", url: "/waggle/v1/product-integrations/test-product" });
    assert.equal(readResponse.statusCode, 200);
    assert.equal(readResponse.json().manifest.toolProvider.auth, "hmac");

    const toolsResponse = await app.inject({ method: "GET", url: "/waggle/v1/product-integrations/test-product/tools" });
    assert.equal(toolsResponse.statusCode, 200);
    assert.ok(toolsResponse.json().tools.some((tool) => tool.name === "sample.read"));

    const patchResponse = await app.inject({
      method: "PATCH",
      url: "/waggle/v1/product-integrations/test-product",
      payload: { displayName: "Test Product Renamed", version: "1.0.1" }
    });
    assert.equal(patchResponse.statusCode, 200);
    assert.equal(patchResponse.json().manifest.displayName, "Test Product Renamed");
    assert.equal(patchResponse.json().registryVersion, 2);
    assert.equal(patchResponse.json().verification.status, "not_verified");

    const verifyResponse = await app.inject({ method: "POST", url: "/waggle/v1/product-integrations/test-product/verify" });
    assert.equal(verifyResponse.statusCode, 200);
    assert.equal(verifyResponse.json().verification.status, "verified");
    assert.equal(verifyResponse.json().productIntegration.status, "verified");

    const invalidResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/product-integrations",
      payload: { ...manifest, productId: "invalid-product", dataBoundary: { ...manifest.dataBoundary, waggleMayStoreBusinessObjects: true } }
    });
    assert.equal(invalidResponse.statusCode, 400);
    assert.equal(invalidResponse.json().error, "invalid_product_integration");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane exposes ProviderBundle-first registration and discovery", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const providerTokenEnv = "WAGGLE_TEST_PROVIDER_TOKEN";
  const previousProviderToken = process.env[providerTokenEnv];
  process.env[providerTokenEnv] = "provider-test-token";
  let providerResolveCalls = 0;
  const providerServer = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      if (request.headers.authorization !== "Bearer provider-test-token") {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ status: "ok", providerId: "provider-test", protocolVersion: "waggle.provider.v0.2" }));
      return;
    }
    if (request.method === "POST" && request.url === "/waggle/capabilities/resolve") {
      if (request.headers.authorization !== "Bearer provider-test-token") {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      providerResolveCalls += 1;
      let body = "";
      request.on("data", (chunk) => { body += String(chunk); });
      request.on("end", () => {
        const envelope = JSON.parse(body);
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({
          requestId: envelope.requestId,
          status: "ok",
          output: {
            enabledTools: ["sample.read"],
            enabledContexts: ["provider-test.current_snapshot"],
            enabledCallbacks: ["provider-test.callbacks"],
            enabledConfirmationBridges: ["provider-test.confirmation"],
            policyHints: { confirmationRequired: ["sample.read"] },
            expiresAt: "2026-06-07T00:15:00.000Z"
          },
          producedAt: "2026-06-07T00:00:00.000Z"
        }));
      });
      return;
    }
    if (request.method === "POST" && request.url === "/waggle/context") {
      if (request.headers.authorization !== "Bearer provider-test-token") {
        response.writeHead(401, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      let body = "";
      request.on("data", (chunk) => { body += String(chunk); });
      request.on("end", () => {
        const envelope = JSON.parse(body);
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({
          requestId: envelope.requestId,
          status: "ok",
          output: {
            contextKey: envelope.payload.contextKey,
            value: { todos: [{ title: "Provider supplied context" }] },
            snapshotVersion: "snapshot_v1",
            evidence: { policy: "store_ref_hash", hash: "sha256:provider-context" }
          },
          producedAt: "2026-06-07T00:00:01.000Z"
        }));
      });
      return;
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "not_found" }));
  });
  await new Promise((resolve) => providerServer.listen(0, "127.0.0.1", resolve));
  const providerPort = providerServer.address().port;
  const providerBaseUrl = `http://127.0.0.1:${providerPort}`;
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app, services } = await createControlPlaneApp({ config });
  try {
    const bundle = {
      schemaVersion: "waggle.provider-bundle.v0.2",
      providerId: "provider-test",
      version: "0.1.0",
      displayName: "Provider Test",
      metadata: { owner: "provider-platform" },
      transport: {
        protocol: "http",
        baseUrl: providerBaseUrl,
        healthPath: "/health",
        capabilitiesResolvePath: "/waggle/capabilities/resolve",
        toolsInvokePath: "/waggle/tools",
        contextsFetchPath: "/waggle/context",
        callbacksDeliverPath: "/waggle/callbacks",
        auth: { mode: "service_token", audience: "waggle-tool-proxy", credentialScope: "provider_transport_only" }
      },
      capabilities: {
        tools: [{
          name: "sample.read",
          providerRef: "provider-test",
          description: "Read sample data",
          inputSchema: { type: "object" },
          outputSchema: { type: "object" },
          requiredScope: "sample.read",
          riskLevel: "low",
          confirmationRequired: false,
          resourceScopes: ["sample"],
          implementationEndpoint: "/waggle/tools/sample.read",
          auditPolicy: "standard",
          timeoutMs: 1000,
          retryPolicy: { maxAttempts: 1 },
          effect: "read",
          directBusinessWrite: false,
          toolProxyRequired: true,
          defaultDecision: "allow",
          agentCallable: true
        }],
        contexts: [{
          key: "provider-test.current_snapshot",
          providerRef: "provider-test",
          description: "Current provider snapshot",
          type: "snapshot",
          outputSchemaRef: "provider-test.snapshot.v1",
          freshness: "run_start",
          redactionPolicyRef: "provider-test.default",
          evidencePolicy: "store_ref_hash"
        }],
        callbacks: [{ eventType: "provider-test.callbacks", schemaRef: "provider-test.callback.v1", delivery: "outbox_retry" }],
        confirmations: [{
          providerId: "provider-test.confirmation",
          owner: "product",
          mode: "callback_then_decide",
          supportedProposalTypes: ["business_effect"],
          supportedDecisions: ["approve", "reject", "revise_via_chat", "expire"],
          callbackEventTypes: ["business_effect.proposed", "confirmation.required"],
          productUiContract: { cardKinds: ["provider-test.confirmation"], exposeToolNameToUser: false, requireBusinessSummary: true, allowStructuredRevision: true }
        }]
      },
      compatibility: { waggleProtocol: "0.7.x", providerSchema: "waggle.provider-bundle.v0.2" },
      riskDefaults: { read: "allow", propose: "allow", write: "product_confirmation_required", destructive: "deny" }
    };

    const createResponse = await app.inject({ method: "POST", url: "/waggle/v1/providers/bundles", payload: bundle });
    assert.equal(createResponse.statusCode, 201);
    assert.equal(createResponse.json().kind, "ProviderBundleRegistryRecord");
    assert.equal(createResponse.json().providerId, "provider-test");
    assert.equal(createResponse.json().bundle.transport.auth.credentialScope, "provider_transport_only");

    const readResponse = await app.inject({ method: "GET", url: "/waggle/v1/providers/bundles/provider-test" });
    assert.equal(readResponse.statusCode, 200);
    assert.equal(readResponse.json().bundle.displayName, "Provider Test");

    const listResponse = await app.inject({ method: "GET", url: "/waggle/v1/providers/bundles" });
    assert.equal(listResponse.statusCode, 200);
    assert.ok(listResponse.json().providerBundles.some((record) => record.providerId === "provider-test"));

    const toolsResponse = await app.inject({ method: "GET", url: "/waggle/v1/providers/provider-test/tools" });
    assert.equal(toolsResponse.statusCode, 200);
    assert.ok(toolsResponse.json().tools.some((tool) => tool.name === "sample.read"));

    const contextsResponse = await app.inject({ method: "GET", url: "/waggle/v1/providers/provider-test/contexts" });
    assert.equal(contextsResponse.statusCode, 200);
    assert.equal(contextsResponse.json().contexts[0].key, "provider-test.current_snapshot");
    assert.equal(contextsResponse.json().contexts[0].evidencePolicy, "store_ref_hash");

    const contextValidationResponse = await app.inject({ method: "POST", url: "/waggle/v1/contexts/validate", payload: { contexts: contextsResponse.json().contexts } });
    assert.equal(contextValidationResponse.statusCode, 200);
    assert.equal(contextValidationResponse.json().ok, true);

    const nonCanonicalContextValidationResponse = await app.inject({ method: "POST", url: "/waggle/v1/contexts/validate", payload: contextsResponse.json().contexts[0] });
    assert.equal(nonCanonicalContextValidationResponse.statusCode, 400);
    assert.equal(nonCanonicalContextValidationResponse.json().ok, false);

    const installationResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/providers/installations",
      payload: {
        providerId: "provider-test",
        providerVersion: "0.1.0",
        externalSystemId: "provider-test-prod",
        tenantRef: "tenant_1",
        authRef: `env://${providerTokenEnv}`,
        transport: bundle.transport
      }
    });
    assert.equal(installationResponse.statusCode, 201);
    assert.equal(installationResponse.json().status, "pending");

    const preVerifyProjectResponse = await app.inject({ method: "POST", url: "/waggle/v1/projects", payload: { displayName: "Provider Binding Project", templateId: "product-provider-default" } });
    assert.equal(preVerifyProjectResponse.statusCode, 201);
    const projectId = preVerifyProjectResponse.json().project.projectId;

    const inactiveAvailabilityResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/provider-availability",
      payload: { providerInstallationId: installationResponse.json().id, scope: { type: "project", projectId }, allowedCapabilities: ["sample.*"] }
    });
    assert.equal(inactiveAvailabilityResponse.statusCode, 409);
    assert.equal(inactiveAvailabilityResponse.json().error, "provider_installation_not_active");

    const verifyInstallationResponse = await app.inject({ method: "POST", url: `/waggle/v1/providers/installations/${installationResponse.json().id}/verify` });
    assert.equal(verifyInstallationResponse.statusCode, 200);
    assert.equal(verifyInstallationResponse.json().status, "active");
    assert.equal(verifyInstallationResponse.json().health.checks.includes("provider_health_http_ok"), true);

    const providerAvailabilityResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/provider-availability",
      payload: { providerInstallationId: installationResponse.json().id, scope: { type: "project", projectId }, allowedCapabilities: ["sample.*", "provider-test.*"], policyHints: { write: "product_confirmation_required" } }
    });
    assert.equal(providerAvailabilityResponse.statusCode, 201);
    assert.equal(providerAvailabilityResponse.json().status, "active");
    assert.equal(providerAvailabilityResponse.json().scope.projectId, projectId);

    await services.storage.repositories.agentPackages.upsert({ ...samplePackageManifest, packageId: "provider-test.profiled", id: "provider-test.profiled", providerRequirements: { agentPackageId: "provider-test.profiled", version: samplePackageManifest.version, optionalTools: ["sample.read"] } });
    const profiledSessionResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/sessions`, payload: { agentPackageId: "provider-test.profiled", actorRef: "provider-user" } });
    assert.equal(profiledSessionResponse.statusCode, 201);
    const profiledSessionId = profiledSessionResponse.json().session.sessionId;
    const providerProfileResponse = await app.inject({ method: "POST", url: `/waggle/v1/sessions/${profiledSessionId}/provider-profile`, payload: { profileName: "profiled", enabledOptionalTools: ["sample.read"] } });
    assert.equal(providerProfileResponse.statusCode, 201);
    assert.equal(providerProfileResponse.json().profileName, "profiled");
    const readProviderProfileResponse = await app.inject({ method: "GET", url: `/waggle/v1/sessions/${profiledSessionId}/provider-profile` });
    assert.equal(readProviderProfileResponse.statusCode, 200);
    assert.deepEqual(readProviderProfileResponse.json().enabledOptionalTools, ["sample.read"]);
    const profiledRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/sessions/${profiledSessionId}/runs`, payload: { input: { message: "use profile selected provider tool" }, idempotencyKey: "profiled-run-001" } });
    assert.equal(profiledRunResponse.statusCode, 201);
    const profiledSurfaceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${profiledRunResponse.json().id}/provider-surface` });
    assert.equal(profiledSurfaceResponse.statusCode, 200);
    assert.equal(profiledSurfaceResponse.json().runProviderSurface.tools.some((tool) => tool.toolName === "sample.read"), true);
    assert.equal(profiledSurfaceResponse.json().runProviderSurface.explain.some((entry) => entry.code === "session_provider_profile_applied"), true);
    assert.equal(providerResolveCalls, 1);

    await services.storage.repositories.agentPackages.upsert({ ...samplePackageManifest, packageId: "provider-test.assistant", id: "provider-test.assistant", providerRequirements: { agentPackageId: "provider-test.assistant", version: samplePackageManifest.version, requiredTools: ["sample.read"], requiredContexts: ["provider-test.current_snapshot"], requiredCallbacks: ["provider-test.callbacks"], requiredConfirmationBridges: ["provider-test.confirmation"], businessEffects: { mode: "proposal_only", confirmationOwner: "product" } } });
    const providerRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: "provider-test.assistant", actorRef: "provider-user", input: { message: "resolve provider capabilities" }, providerRequest: { requestedTools: ["sample.read"], requestedContexts: ["provider-test.current_snapshot"], requestedCallbacks: ["provider-test.callbacks"], requestedConfirmationBridge: "provider-test.confirmation" } } });
    assert.equal(providerRunResponse.statusCode, 201);
    assert.equal(providerResolveCalls, 2);
    const providerSurfaceExplainResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${providerRunResponse.json().runId}/provider-surface/explain` });
    assert.equal(providerSurfaceExplainResponse.statusCode, 200);
    assert.ok(providerSurfaceExplainResponse.json().explain.some((entry) => entry.code === "provider_capabilities_resolved"));
    const agentNarrowedPackage = {
      ...samplePackageManifest,
      packageId: "provider-test.agent-narrowed",
      id: "provider-test.agent-narrowed",
      defaultAgentId: "reader",
      agents: [{ agentId: "reader", displayName: "Reader", role: "assistant", runnable: { fromRunRequest: true, default: true }, policyOverlay: { allowedTools: ["waggle.event.emit"] } }],
      providerRequirements: { agentPackageId: "provider-test.agent-narrowed", version: samplePackageManifest.version, optionalTools: ["sample.read"] }
    };
    await services.storage.repositories.agentPackages.upsert(agentNarrowedPackage);
    const agentNarrowedRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: "provider-test.agent-narrowed", actorRef: "provider-user", input: { message: "agent narrows provider tools" } } });
    assert.equal(agentNarrowedRunResponse.statusCode, 201);
    const agentNarrowedSurfaceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${agentNarrowedRunResponse.json().runId}/provider-surface` });
    assert.equal(agentNarrowedSurfaceResponse.statusCode, 200);
    assert.equal(agentNarrowedSurfaceResponse.json().runProviderSurface.tools.some((tool) => tool.toolName === "sample.read"), false);
    assert.ok(agentNarrowedSurfaceResponse.json().runProviderSurface.explain.some((entry) => entry.details?.rootAgentId === "reader"));
    await new LocalRunExecutionService(services.storage.repositories, { defaultModel: localFauxModel }).executeRun({ runId: providerRunResponse.json().runId, workerId: "provider-context-worker", poolId: "provider-context-pool" });
    assert.equal((await services.storage.repositories.contextFetchRecords.list()).some((record) => record.runId === providerRunResponse.json().runId && record.contextKey === "provider-test.current_snapshot" && record.status === "fetched"), true);

    const providerAvailabilityListResponse = await app.inject({ method: "GET", url: `/waggle/v1/provider-availability?scopeType=project&scopeRef=${projectId}` });
    assert.equal(providerAvailabilityListResponse.statusCode, 200);
    assert.equal(providerAvailabilityListResponse.json().providerAvailability.length, 1);

    const patchedAvailabilityResponse = await app.inject({ method: "PATCH", url: `/waggle/v1/provider-availability/${providerAvailabilityResponse.json().id}`, payload: { allowedCapabilities: ["sample.read"] } });
    assert.equal(patchedAvailabilityResponse.statusCode, 200);
    assert.deepEqual(patchedAvailabilityResponse.json().allowedCapabilities, ["sample.read"]);

    const disabledAvailabilityResponse = await app.inject({ method: "POST", url: `/waggle/v1/provider-availability/${providerAvailabilityResponse.json().id}/disable` });
    assert.equal(disabledAvailabilityResponse.statusCode, 200);
    assert.equal(disabledAvailabilityResponse.json().status, "disabled");

    const suspendedInstallationResponse = await app.inject({ method: "POST", url: `/waggle/v1/providers/installations/${installationResponse.json().id}/suspend` });
    assert.equal(suspendedInstallationResponse.statusCode, 200);
    assert.equal(suspendedInstallationResponse.json().status, "suspended");

    const reactivatedAvailabilityResponse = await app.inject({ method: "PATCH", url: `/waggle/v1/provider-availability/${providerAvailabilityResponse.json().id}`, payload: { status: "active" } });
    assert.equal(reactivatedAvailabilityResponse.statusCode, 409);
    assert.equal(reactivatedAvailabilityResponse.json().error, "provider_installation_not_active");

    const unsafeBundleResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/providers/bundles",
      payload: { ...bundle, providerId: "provider-unsafe", riskDefaults: { ...bundle.riskDefaults, destructive: "allow" } }
    });
    assert.equal(unsafeBundleResponse.statusCode, 400);
    assert.equal(unsafeBundleResponse.json().error, "invalid_provider_bundle");
  } finally {
    if (previousProviderToken === undefined) delete process.env[providerTokenEnv];
    else process.env[providerTokenEnv] = previousProviderToken;
    await app.close();
    await new Promise((resolve) => providerServer.close(resolve));
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("disabled ProductIntegration blocks new AgentRuns", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app } = await createControlPlaneApp({ config });
  try {
    const disableResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/product-integrations/sample-product/disable",
      payload: { reason: "maintenance" }
    });
    assert.equal(disableResponse.statusCode, 200);
    assert.equal(disableResponse.json().status, "disabled");
    assert.equal(disableResponse.json().disabledReason, "maintenance");

    const verifyDisabledResponse = await app.inject({ method: "POST", url: "/waggle/v1/product-integrations/sample-product/verify" });
    assert.equal(verifyDisabledResponse.statusCode, 200);
    assert.equal(verifyDisabledResponse.json().verification.status, "verified");
    assert.equal(verifyDisabledResponse.json().productIntegration.status, "disabled");

    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_disabled_product_1",
        productId: "sample-product",
        productSessionId: "product_session_disabled_1",
        workspaceId: "workspace_disabled_1",
        actorUserId: "user_disabled_1",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);

    const createRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_disabled_product_1/runs",
      payload: { id: "run_disabled_product_1" }
    });
    assert.equal(createRunResponse.statusCode, 409);
    assert.equal(createRunResponse.json().error, "product_integration_disabled");
    assert.equal(createRunResponse.json().productId, "sample-product");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane exposes usable Tool Registry APIs", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app } = await createControlPlaneApp({ config });
  try {
    const listToolsResponse = await app.inject({ method: "GET", url: "/waggle/v1/tools" });
    assert.equal(listToolsResponse.statusCode, 200);
    assert.ok(listToolsResponse.json().tools.some((tool) => tool.name === "sample.read"));

    const readToolResponse = await app.inject({ method: "GET", url: "/waggle/v1/tools/sample.read" });
    assert.equal(readToolResponse.statusCode, 200);
    assert.equal(readToolResponse.json().name, "sample.read");
    assert.equal(readToolResponse.json().effect, "read");

    const missingToolResponse = await app.inject({ method: "GET", url: "/waggle/v1/tools/sample.missing" });
    assert.equal(missingToolResponse.statusCode, 404);
    assert.equal(missingToolResponse.json().error, "tool_not_found");

    const validToolResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/tools/validate",
      payload: readToolResponse.json()
    });
    assert.equal(validToolResponse.statusCode, 200);
    assert.equal(validToolResponse.json().valid, true);
    assert.deepEqual(validToolResponse.json().errors, []);

    const invalidToolResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/tools/validate",
      payload: {
        name: "sample.unsafe_write",
        description: "Unsafe write without confirmation or idempotency",
        inputSchema: { type: "object" },
        outputSchema: { type: "object" },
        requiredScope: "sample:write",
        riskLevel: "high",
        confirmationRequired: false,
        resourceScopes: ["workspace"],
        implementationEndpoint: "product-tool-provider.sample.unsafe_write",
        auditPolicy: "summary",
        timeoutMs: 1000,
        retryPolicy: { maxAttempts: 1 },
        effect: "write",
        directBusinessWrite: false
      }
    });
    assert.equal(invalidToolResponse.statusCode, 200);
    assert.equal(invalidToolResponse.json().valid, false);
    assert.ok(invalidToolResponse.json().errors.some((error) => error.includes("must require confirmation")));
    assert.ok(invalidToolResponse.json().errors.some((error) => error.includes("must require idempotency")));

    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_tool_registry_1",
        productId: "sample-product",
        productSessionId: "product_session_tool_registry_1",
        workspaceId: "workspace_tool_registry_1",
        actorUserId: "user_tool_registry_1",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);

    const createRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_tool_registry_1/runs",
      payload: { id: "run_tool_registry_1" }
    });
    assert.equal(createRunResponse.statusCode, 201);

    const explainResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/tools/explain-permission",
      payload: {
        runId: "run_tool_registry_1",
        toolName: "sample.read",
        now: "2026-05-17T00:01:00.000Z"
      }
    });
    assert.equal(explainResponse.statusCode, 200);
    assert.equal(explainResponse.json().toolName, "sample.read");
    assert.equal(explainResponse.json().decision, "allow");
    assert.ok(explainResponse.json().matchedRules.some((rule) => rule.source === "tool_definition"));

    const deniedExplainResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/tools/explain-permission",
      payload: {
        runId: "run_tool_registry_1",
        toolName: "shell.exec",
        now: "2026-05-17T00:01:00.000Z"
      }
    });
    assert.equal(deniedExplainResponse.statusCode, 200);
    assert.equal(deniedExplainResponse.json().decision, "deny");
    assert.equal(deniedExplainResponse.json().reason, "protected_tool_family");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane executes memory and proposal governance APIs", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app, services } = await createControlPlaneApp({ config });
  try {
    const now = "2026-05-18T00:00:00.000Z";
    await services.storage.repositories.memoryRecords.create({
      id: "memory_http_1",
      scope: "user",
      ownerUserId: "user_memory_http_1",
      workspaceId: "workspace_memory_internal_1",
      packageId: "sample.assistant",
      content: "User prefers concise summaries",
      sourceType: "manual",
      confidence: 0.9,
      sensitivity: "normal",
      createdAt: now,
      updatedAt: now,
      accessPolicy: {}
    });
    await services.storage.repositories.memoryRecords.create({
      id: "memory_http_secret_1",
      scope: "user",
      ownerUserId: "user_memory_http_1",
      content: "Secret memory should not be recalled",
      sourceType: "manual",
      confidence: 1,
      sensitivity: "secret",
      createdAt: now,
      updatedAt: now,
      accessPolicy: {}
    });

    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_memory_http_1",
        productId: "sample-product",
        productSessionId: "product_session_memory_http_1",
        workspaceId: "workspace_memory_internal_1",
        actorUserId: "user_memory_http_1",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);

    const createRunResponse = await app.inject({ method: "POST", url: "/waggle/v1/sessions/session_memory_http_1/runs", payload: { id: "run_memory_http_1" } });
    assert.equal(createRunResponse.statusCode, 201);

    const listMemoryResponse = await app.inject({ method: "GET", url: "/waggle/v1/memory/records" });
    assert.equal(listMemoryResponse.statusCode, 200);
    const listedMemory = listMemoryResponse.json().records.find((record) => record.id === "memory_http_1");
    assert.equal(listedMemory.content, "User prefers concise summaries");
    assert.equal("workspaceId" in listedMemory, false);

    const recallResponse = await app.inject({ method: "POST", url: "/waggle/v1/memory/recall", payload: { ownerUserId: "user_memory_http_1", query: "concise", limit: 5 } });
    assert.equal(recallResponse.statusCode, 200);
    assert.deepEqual(recallResponse.json().records.map((record) => record.id), ["memory_http_1"]);
    assert.equal("workspaceId" in recallResponse.json().records[0], false);

    const proposeWriteResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/memory/propose-write",
      payload: {
        runId: "run_memory_http_1",
        sessionId: "session_memory_http_1",
        ownerUserId: "user_memory_http_1",
        workspaceId: "workspace_memory_internal_1",
        packageId: "sample.assistant",
        content: "Remember the user's preferred summary style",
        reason: "user_requested_memory"
      }
    });
    assert.equal(proposeWriteResponse.statusCode, 201);
    assert.equal(proposeWriteResponse.json().proposal.proposalType, "memory_write");
    assert.equal(proposeWriteResponse.json().proposal.status, "pending");
    assert.equal("workspaceId" in proposeWriteResponse.json().proposal, false);
    assert.equal("workspaceId" in proposeWriteResponse.json().proposal.proposedMemory, false);

    const memoryEventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_memory_http_1/memory-events" });
    assert.equal(memoryEventsResponse.statusCode, 200);
    assert.equal(memoryEventsResponse.json().proposals.length, 1);
    assert.equal(memoryEventsResponse.json().proposals[0].proposalType, "memory_write");

    const proposeForgetResponse = await app.inject({ method: "POST", url: "/waggle/v1/memory/propose-forget", payload: { memoryId: "memory_http_1", reason: "user_requested_forget" } });
    assert.equal(proposeForgetResponse.statusCode, 201);
    assert.equal(proposeForgetResponse.json().proposal.proposalType, "memory_forget");
    assert.equal(proposeForgetResponse.json().proposal.targetMemoryId, "memory_http_1");

    const deleteMemoryResponse = await app.inject({ method: "DELETE", url: "/waggle/v1/memory/records/memory_http_1" });
    assert.equal(deleteMemoryResponse.statusCode, 202);
    assert.equal(deleteMemoryResponse.json().proposal.proposalType, "memory_forget");
    assert.equal(deleteMemoryResponse.json().proposal.targetMemoryId, "memory_http_1");
    assert.equal("workspaceId" in deleteMemoryResponse.json().proposal, false);

    const memoryAfterDeleteRequestResponse = await app.inject({ method: "GET", url: "/waggle/v1/memory/records" });
    assert.equal(memoryAfterDeleteRequestResponse.statusCode, 200);
    assert.ok(memoryAfterDeleteRequestResponse.json().records.some((record) => record.id === "memory_http_1"));

    const createProposalResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/proposals",
      payload: {
        id: "change_proposal_http_1",
        proposalType: "policy",
        proposedBy: "product_backend",
        packageId: "sample.assistant",
        summary: "Tighten default memory policy",
        rationale: "Limit long-term memory writes to confirmed facts",
        diff: { policy: "confirmed_memory_only" },
        requiredEvals: ["policy-smoke"]
      }
    });
    assert.equal(createProposalResponse.statusCode, 201);
    assert.equal(createProposalResponse.json().proposal.status, "needs_review");

    const runEvalsResponse = await app.inject({ method: "POST", url: "/waggle/v1/proposals/change_proposal_http_1/run-evals" });
    assert.equal(runEvalsResponse.statusCode, 200);
    assert.equal(runEvalsResponse.json().evalResult.status, "passed");
    assert.deepEqual(runEvalsResponse.json().evalResult.requiredEvals, ["policy-smoke"]);

    const approveProposalResponse = await app.inject({ method: "POST", url: "/waggle/v1/proposals/change_proposal_http_1/approve" });
    assert.equal(approveProposalResponse.statusCode, 200);
    assert.equal(approveProposalResponse.json().proposal.status, "approved");

    const createRejectedProposalResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/proposals",
      payload: { id: "change_proposal_http_reject_1", packageId: "sample.assistant", summary: "Reject unsafe prompt change" }
    });
    assert.equal(createRejectedProposalResponse.statusCode, 201);

    const rejectProposalResponse = await app.inject({ method: "POST", url: "/waggle/v1/proposals/change_proposal_http_reject_1/reject" });
    assert.equal(rejectProposalResponse.statusCode, 200);
    assert.equal(rejectProposalResponse.json().proposal.status, "rejected");

    const readProposalResponse = await app.inject({ method: "GET", url: "/waggle/v1/proposals/change_proposal_http_1" });
    assert.equal(readProposalResponse.statusCode, 200);
    assert.equal(readProposalResponse.json().proposal.summary, "Tighten default memory policy");

    const listProposalsResponse = await app.inject({ method: "GET", url: "/waggle/v1/proposals" });
    assert.equal(listProposalsResponse.statusCode, 200);
    assert.ok(listProposalsResponse.json().proposals.some((proposal) => proposal.id === "change_proposal_http_1"));
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane manages AgentPackage registry release and rollback", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app } = await createControlPlaneApp({ config });
  try {
    const seededVersionsResponse = await app.inject({ method: "GET", url: "/waggle/v1/packages/sample.assistant/versions" });
    assert.equal(seededVersionsResponse.statusCode, 200);
    assert.ok(seededVersionsResponse.json().versions.some((version) => version.version === "0.7.0" && version.status === "draft"));

    const seededVersionResponse = await app.inject({ method: "GET", url: "/waggle/v1/packages/sample.assistant/versions/0.7.0" });
    assert.equal(seededVersionResponse.statusCode, 200);
    assert.equal(seededVersionResponse.json().packageId, "sample.assistant");
    assert.equal(seededVersionResponse.json().version, "0.7.0");

    const packageV1 = createPackageManifest("sample.release-assistant", "1.0.0");
    const registerResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages", payload: packageV1 });
    assert.equal(registerResponse.statusCode, 201);
    assert.equal(registerResponse.json().packageId, "sample.release-assistant");
    assert.equal(registerResponse.json().version, "1.0.0");
    assert.equal(registerResponse.json().status, "draft");
    assert.ok(registerResponse.json().manifestHash.startsWith("sha256:"));

    const duplicateResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages", payload: packageV1 });
    assert.equal(duplicateResponse.statusCode, 409);
    assert.equal(duplicateResponse.json().error, "agent_package_version_already_exists");

    const listPackagesResponse = await app.inject({ method: "GET", url: "/waggle/v1/packages" });
    assert.equal(listPackagesResponse.statusCode, 200);
    assert.ok(listPackagesResponse.json().packages.some((manifest) => manifest.packageId === "sample.release-assistant"));

    const readPackageResponse = await app.inject({ method: "GET", url: "/waggle/v1/packages/sample.release-assistant" });
    assert.equal(readPackageResponse.statusCode, 200);
    assert.equal(readPackageResponse.json().version, "1.0.0");

    const validateResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages/sample.release-assistant/versions/1.0.0/validate" });
    assert.equal(validateResponse.statusCode, 200);
    assert.equal(validateResponse.json().validation.valid, true);
    assert.equal(validateResponse.json().version.status, "validated");

    const evalResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages/sample.release-assistant/versions/1.0.0/eval" });
    assert.equal(evalResponse.statusCode, 200);
    assert.equal(evalResponse.json().evalResult.status, "passed");
    assert.equal(evalResponse.json().version.status, "approved");

    const releaseResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages/sample.release-assistant/versions/1.0.0/release" });
    assert.equal(releaseResponse.statusCode, 200);
    assert.equal(releaseResponse.json().status, "released");

    const packageV2 = createPackageManifest("sample.release-assistant", "1.1.0");
    const createVersionResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages/sample.release-assistant/versions", payload: packageV2 });
    assert.equal(createVersionResponse.statusCode, 201);
    assert.equal(createVersionResponse.json().status, "draft");

    const draftRollbackResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages/sample.release-assistant/versions/1.1.0/rollback" });
    assert.equal(draftRollbackResponse.statusCode, 400);
    assert.equal(draftRollbackResponse.json().error, "agent_package_version_not_releasable_for_rollback");

    const releaseV2Response = await app.inject({ method: "POST", url: "/waggle/v1/packages/sample.release-assistant/versions/1.1.0/release" });
    assert.equal(releaseV2Response.statusCode, 200);
    assert.equal(releaseV2Response.json().status, "released");

    const readReleasedPackageResponse = await app.inject({ method: "GET", url: "/waggle/v1/packages/sample.release-assistant" });
    assert.equal(readReleasedPackageResponse.statusCode, 200);
    assert.equal(readReleasedPackageResponse.json().version, "1.1.0");

    const releasesResponse = await app.inject({ method: "GET", url: "/waggle/v1/releases" });
    assert.equal(releasesResponse.statusCode, 200);
    const releaseStatuses = new Map(releasesResponse.json().releases.map((release) => [release.id, release.status]));
    assert.equal(releaseStatuses.get("sample.release-assistant@1.0.0"), "rolled_back");
    assert.equal(releaseStatuses.get("sample.release-assistant@1.1.0"), "released");

    const readReleaseResponse = await app.inject({ method: "GET", url: "/waggle/v1/releases/sample.release-assistant@1.1.0" });
    assert.equal(readReleaseResponse.statusCode, 200);
    assert.equal(readReleaseResponse.json().release.version, "1.1.0");

    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_package_release_1",
        productId: "sample-product",
        productSessionId: "product_session_package_release_1",
        workspaceId: "workspace_package_release_1",
        actorUserId: "user_package_release_1",
        packageRef: { id: "sample.release-assistant", version: "1.1.0" }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);

    const createRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_package_release_1/runs",
      payload: { id: "run_package_release_1" }
    });
    assert.equal(createRunResponse.statusCode, 201);
    assert.equal(createRunResponse.json().packageRef.version, "1.1.0");

    const releaseApiRollbackResponse = await app.inject({ method: "POST", url: "/waggle/v1/releases/sample.release-assistant@1.0.0/rollback" });
    assert.equal(releaseApiRollbackResponse.statusCode, 200);
    assert.equal(releaseApiRollbackResponse.json().release.status, "released");
    assert.equal(releaseApiRollbackResponse.json().release.version, "1.0.0");

    const rollbackResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages/sample.release-assistant/versions/1.0.0/rollback" });
    assert.equal(rollbackResponse.statusCode, 200);
    assert.equal(rollbackResponse.json().status, "released");
    assert.equal(rollbackResponse.json().version, "1.0.0");

    const readRolledBackPackageResponse = await app.inject({ method: "GET", url: "/waggle/v1/packages/sample.release-assistant" });
    assert.equal(readRolledBackPackageResponse.statusCode, 200);
    assert.equal(readRolledBackPackageResponse.json().version, "1.0.0");

    const readHistoricalRunResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_package_release_1" });
    assert.equal(readHistoricalRunResponse.statusCode, 200);
    assert.equal(readHistoricalRunResponse.json().packageRef.version, "1.1.0");
    assert.equal("workspaceId" in readHistoricalRunResponse.json(), false);
    assert.equal("workspaceViewId" in readHistoricalRunResponse.json(), false);

    const versionsResponse = await app.inject({ method: "GET", url: "/waggle/v1/packages/sample.release-assistant/versions" });
    assert.equal(versionsResponse.statusCode, 200);
    const versionStatuses = new Map(versionsResponse.json().versions.map((version) => [version.version, version.status]));
    assert.equal(versionStatuses.get("1.0.0"), "released");
    assert.equal(versionStatuses.get("1.1.0"), "rolled_back");

    const deprecateResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages/sample.release-assistant/versions/1.1.0/deprecate" });
    assert.equal(deprecateResponse.statusCode, 200);
    assert.equal(deprecateResponse.json().status, "deprecated");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane enforces run-scoped provider surfaces across Product Mode packages", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-prd-provider-surface-"));
  const providerTokenEnv = "WAGGLE_PRD_PROVIDER_TOKEN";
  const previousProviderToken = process.env[providerTokenEnv];
  process.env[providerTokenEnv] = "prd-provider-token";
  const providerToolCalls = [];
  const providerResolvePayloads = [];
  const providerServer = createServer((request, response) => {
    if (request.headers.authorization !== "Bearer prd-provider-token") {
      response.writeHead(401, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ status: "ok", providerId: "prd-provider", protocolVersion: "waggle.provider.v0.2" }));
      return;
    }
    if (request.method === "POST" && request.url === "/waggle/capabilities/resolve") {
      let body = "";
      request.on("data", (chunk) => { body += String(chunk); });
      request.on("end", () => {
        const envelope = JSON.parse(body);
        providerResolvePayloads.push(envelope.payload);
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({
          requestId: envelope.requestId,
          status: "ok",
          output: {
            enabledTools: ["prd.task.search", "prd.task.propose_delta", "prd.decision.analyze"],
            expiresAt: "2026-12-31T00:15:00.000Z"
          },
          producedAt: "2026-06-07T00:00:00.000Z"
        }));
      });
      return;
    }
    if (request.method === "POST" && request.url === "/waggle/tools") {
      let body = "";
      request.on("data", (chunk) => { body += String(chunk); });
      request.on("end", () => {
        const envelope = JSON.parse(body);
        providerToolCalls.push(envelope.payload);
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({
          requestId: envelope.requestId,
          status: "ok",
          output: { result: { toolName: envelope.payload.toolName, records: [{ title: "Meeting note", source: "prd-provider" }] } },
          producedAt: "2026-06-07T00:00:01.000Z"
        }));
      });
      return;
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "not_found" }));
  });
  await new Promise((resolve) => providerServer.listen(0, "127.0.0.1", resolve));
  const providerBaseUrl = `http://127.0.0.1:${providerServer.address().port}`;
  const config = loadControlPlaneConfigFromEnv({ WAGGLE_PROFILE: "desktop-local", WAGGLE_STORAGE_DRIVER: "sqlite", WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db") });
  const baseServices = await createControlPlaneServices(config);
  const services = {
    ...baseServices,
    runExecutions: new LocalRunExecutionService(baseServices.storage.repositories, { runtimeAdapter: prdProviderSurfaceRuntimeAdapter, defaultModel: localFauxModel })
  };
  const { app } = await createControlPlaneApp({ config, services });
  try {
    await services.storage.repositories.agentPackages.upsert(createPrdPackage("prd.task-manager", ["prd.task.search", "prd.task.propose_delta", "prd.decision.analyze"], { requiredTools: ["prd.task.search"], optionalTools: ["prd.task.propose_delta"] }));
    await services.storage.repositories.agentPackages.upsert(createPrdPackage("prd.decision-council", ["prd.task.search", "prd.task.propose_delta", "prd.decision.analyze"], { requiredTools: ["prd.decision.analyze"] }));

    const bundleResponse = await app.inject({ method: "POST", url: "/waggle/v1/providers/bundles", payload: createPrdProviderBundle(providerBaseUrl, ["prd.task.search", "prd.task.propose_delta", "prd.decision.analyze"]) });
    assert.equal(bundleResponse.statusCode, 201, JSON.stringify(bundleResponse.json()));
    const installationResponse = await app.inject({ method: "POST", url: "/waggle/v1/providers/installations", payload: { providerId: "prd-provider", providerVersion: "0.1.0", externalSystemId: "prd-product", tenantRef: "tenant-prd", authRef: `env://${providerTokenEnv}`, transport: bundleResponse.json().bundle.transport } });
    assert.equal(installationResponse.statusCode, 201);
    const verifyResponse = await app.inject({ method: "POST", url: `/waggle/v1/providers/installations/${installationResponse.json().id}/verify` });
    assert.equal(verifyResponse.statusCode, 200);

    const projectResponse = await app.inject({ method: "POST", url: "/waggle/v1/projects", payload: { displayName: "PRD Provider Surface Product Project", externalRef: "prd:user:yong:default", external: { provider: "prd-product", tenantRef: "tenant-prd", projectRef: "default" }, templateId: "product-provider-default" } });
    assert.equal(projectResponse.statusCode, 201);
    const projectId = projectResponse.json().project.projectId;
    const availabilityResponse = await app.inject({ method: "POST", url: "/waggle/v1/provider-availability", payload: { providerInstallationId: installationResponse.json().id, scope: { type: "project", projectId }, allowedCapabilities: ["prd.*"], policyHints: { write: "product_confirmation_required" } } });
    assert.equal(availabilityResponse.statusCode, 201);

    const taskRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: "prd.task-manager", actorRef: "user:prd", input: { message: "From the meeting notes, find task candidates without enabling optional write proposals." }, idempotencyKey: "prd-surface-task-001" } });
    assert.equal(taskRunResponse.statusCode, 201);
    const taskSurfaceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${taskRunResponse.json().runId}/provider-surface` });
    assert.equal(taskSurfaceResponse.statusCode, 200);
    assert.deepEqual(taskSurfaceResponse.json().runProviderSurface.tools.map((tool) => tool.toolName), ["prd.task.search"]);
    assert.equal(taskSurfaceResponse.json().runProviderSurface.tools.some((tool) => tool.toolName === "prd.task.propose_delta"), false);
    assert.equal(taskSurfaceResponse.json().runProviderSurface.tools.some((tool) => tool.toolName === "prd.decision.analyze"), false);
    assert.equal(providerResolvePayloads.at(-1).packageRequirements.requiredTools[0], "prd.task.search");

    const executeTaskResponse = await app.inject({ method: "POST", url: `/waggle/v1/runs/${taskRunResponse.json().runId}/execute`, payload: { workerId: "worker_prd_surface", poolId: "pool_prd_surface" } });
    assert.equal(executeTaskResponse.statusCode, 200);
    assert.equal(executeTaskResponse.json().run.status, "succeeded", JSON.stringify(executeTaskResponse.json()));
    assert.match(executeTaskResponse.json().run.resultSummary.finalText, /PRD_PROVIDER_SURFACE_ISOLATION_OK/u);
    assert.deepEqual(providerToolCalls.map((call) => call.toolName), ["prd.task.search"]);

    const taskPermissionsResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${taskRunResponse.json().runId}/permission-decisions` });
    assert.equal(taskPermissionsResponse.statusCode, 200);
    assert.equal(taskPermissionsResponse.json().decisions.some((decision) => decision.toolCallId === `tool_call_${taskRunResponse.json().runId}_task_search` && decision.decision === "allow"), true);
    assert.equal(taskPermissionsResponse.json().decisions.some((decision) => decision.toolCallId === `tool_call_${taskRunResponse.json().runId}_decision_leak_attempt` && decision.decision === "deny" && decision.reason === "run_permission_boundary_missing_tool"), true);
    const taskEvidenceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${taskRunResponse.json().runId}/evidence` });
    assert.equal(taskEvidenceResponse.statusCode, 200);
    assert.equal(taskEvidenceResponse.json().runProviderSurface.tools.some((tool) => tool.toolName === "prd.decision.analyze"), false);
    const deniedCrossPackageCall = taskEvidenceResponse.json().toolCalls.find((toolCall) => toolCall.id === `tool_call_${taskRunResponse.json().runId}_decision_leak_attempt`);
    assert.equal(deniedCrossPackageCall.status, "denied");
    assert.equal("toolName" in deniedCrossPackageCall, false);
    assert.equal("toolName" in deniedCrossPackageCall.publicView, false);
    assert.equal(taskEvidenceResponse.json().redaction.secretsIncluded, false);

    const taskOptionalRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: "prd.task-manager", actorRef: "user:prd", input: { message: "Now produce a task delta proposal." }, providerRequest: { requestedTools: ["prd.task.propose_delta"], reason: "User asked for a product-owned proposal" }, idempotencyKey: "prd-surface-task-optional-001" } });
    assert.equal(taskOptionalRunResponse.statusCode, 201);
    const taskOptionalSurfaceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${taskOptionalRunResponse.json().runId}/provider-surface` });
    assert.deepEqual(taskOptionalSurfaceResponse.json().runProviderSurface.tools.map((tool) => tool.toolName), ["prd.task.search", "prd.task.propose_delta"]);

    const decisionRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: "prd.decision-council", actorRef: "user:prd", input: { message: "Analyze the decision note." }, idempotencyKey: "prd-surface-decision-001" } });
    assert.equal(decisionRunResponse.statusCode, 201);
    const decisionSurfaceResponse = await app.inject({ method: "GET", url: `/waggle/v1/runs/${decisionRunResponse.json().runId}/provider-surface` });
    assert.deepEqual(decisionSurfaceResponse.json().runProviderSurface.tools.map((tool) => tool.toolName), ["prd.decision.analyze"]);
    assert.equal(decisionSurfaceResponse.json().runProviderSurface.tools.some((tool) => tool.toolName === "prd.task.search"), false);

    const undeclaredRunResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectId}/runs`, payload: { agentPackageId: "prd.task-manager", actorRef: "user:prd", input: { message: "Try to use a decision tool from the task package." }, providerRequest: { requestedTools: ["prd.decision.analyze"], reason: "This must not cross the package boundary" }, idempotencyKey: "prd-surface-undeclared-001" } });
    assert.equal(undeclaredRunResponse.statusCode, 409);
    assert.equal(undeclaredRunResponse.json().error, "provider_request_undeclared_capability");
  } finally {
    await app.close();
    await new Promise((resolve) => providerServer.close(resolve));
    if (previousProviderToken === undefined) delete process.env[providerTokenEnv];
    else process.env[providerTokenEnv] = previousProviderToken;
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane rejects provider-resolved capabilities outside ProviderBundle catalog", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-prd-provider-unknown-"));
  const providerTokenEnv = "WAGGLE_PRD_UNKNOWN_PROVIDER_TOKEN";
  const previousProviderToken = process.env[providerTokenEnv];
  process.env[providerTokenEnv] = "prd-unknown-provider-token";
  const providerServer = createServer((request, response) => {
    if (request.headers.authorization !== "Bearer prd-unknown-provider-token") {
      response.writeHead(401, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ status: "ok", providerId: "prd-provider", protocolVersion: "waggle.provider.v0.2" }));
      return;
    }
    if (request.method === "POST" && request.url === "/waggle/capabilities/resolve") {
      let body = "";
      request.on("data", (chunk) => { body += String(chunk); });
      request.on("end", () => {
        const envelope = JSON.parse(body);
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({
          requestId: envelope.requestId,
          status: "ok",
          output: { enabledTools: ["prd.task.search", "prd.admin.delete_all"] },
          producedAt: "2026-06-07T00:00:00.000Z"
        }));
      });
      return;
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "not_found" }));
  });
  await new Promise((resolve) => providerServer.listen(0, "127.0.0.1", resolve));
  const providerBaseUrl = `http://127.0.0.1:${providerServer.address().port}`;
  const config = loadControlPlaneConfigFromEnv({ WAGGLE_PROFILE: "desktop-local", WAGGLE_STORAGE_DRIVER: "sqlite", WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db") });
  const { app, services } = await createControlPlaneApp({ config });
  try {
    await services.storage.repositories.agentPackages.upsert(createPrdPackage("prd.unknown-catalog", ["prd.task.search"], { requiredTools: ["prd.task.search"] }));
    const bundleResponse = await app.inject({ method: "POST", url: "/waggle/v1/providers/bundles", payload: createPrdProviderBundle(providerBaseUrl, ["prd.task.search"]) });
    assert.equal(bundleResponse.statusCode, 201, JSON.stringify(bundleResponse.json()));
    const installationResponse = await app.inject({ method: "POST", url: "/waggle/v1/providers/installations", payload: { providerId: "prd-provider", providerVersion: "0.1.0", externalSystemId: "prd-product", tenantRef: "tenant-prd", authRef: `env://${providerTokenEnv}`, transport: bundleResponse.json().bundle.transport } });
    assert.equal(installationResponse.statusCode, 201);
    const verifyResponse = await app.inject({ method: "POST", url: `/waggle/v1/providers/installations/${installationResponse.json().id}/verify` });
    assert.equal(verifyResponse.statusCode, 200);
    const projectResponse = await app.inject({ method: "POST", url: "/waggle/v1/projects", payload: { displayName: "PRD Unknown Capability Project", externalRef: "prd:unknown:catalog", external: { provider: "prd-product", tenantRef: "tenant-prd", projectRef: "unknown" }, templateId: "product-provider-default" } });
    assert.equal(projectResponse.statusCode, 201);
    const availabilityResponse = await app.inject({ method: "POST", url: "/waggle/v1/provider-availability", payload: { providerInstallationId: installationResponse.json().id, scope: { type: "project", projectId: projectResponse.json().project.projectId }, allowedCapabilities: ["prd.*"] } });
    assert.equal(availabilityResponse.statusCode, 201);
    const runResponse = await app.inject({ method: "POST", url: `/waggle/v1/projects/${projectResponse.json().project.projectId}/runs`, payload: { agentPackageId: "prd.unknown-catalog", actorRef: "user:prd", input: { message: "Provider must not expose out-of-catalog tools." }, idempotencyKey: "prd-unknown-catalog-001" } });
    assert.equal(runResponse.statusCode, 409);
    assert.equal(runResponse.json().error, "provider_resolved_unknown_capability");
    assert.deepEqual(runResponse.json().details.unknownCapabilities, ["tool:prd.admin.delete_all"]);
  } finally {
    await app.close();
    await new Promise((resolve) => providerServer.close(resolve));
    if (previousProviderToken === undefined) delete process.env[providerTokenEnv];
    else process.env[providerTokenEnv] = previousProviderToken;
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Project API rejects legacy project type fields before runtime semantics", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-project-typeless-"));
  const config = loadControlPlaneConfigFromEnv({ WAGGLE_PROFILE: "desktop-local", WAGGLE_STORAGE_DRIVER: "sqlite", WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db") });
  const { app } = await createControlPlaneApp({ config });
  try {
    const kindResponse = await app.inject({ method: "POST", url: "/waggle/v1/projects", payload: { displayName: "Legacy kind", kind: "managed_project", templateId: "desktop-default" } });
    assert.equal(kindResponse.statusCode, 400);
    assert.equal(kindResponse.json().error, "invalid_project_request");
    const sourceResponse = await app.inject({ method: "POST", url: "/waggle/v1/projects:upsert", payload: { displayName: "Legacy source", source: { type: "managed" }, externalRef: "legacy:source", templateId: "desktop-default" } });
    assert.equal(sourceResponse.statusCode, 400);
    assert.equal(sourceResponse.json().error, "invalid_project_request");
    const nestedRunProjectResponse = await app.inject({ method: "POST", url: "/waggle/v1/runs", payload: { project: { displayName: "Nested legacy source", source: { type: "managed" }, templateId: "desktop-default" }, agentPackageId: "sample.assistant", actorRef: "user:typeless", input: { message: "should reject legacy project type" } } });
    assert.equal(nestedRunProjectResponse.statusCode, 400);
    assert.equal(nestedRunProjectResponse.json().error, "invalid_project_run_request");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("AgentPackage Registry rejects invalid package manifests", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app } = await createControlPlaneApp({ config });
  try {
    const invalidManifest = {
      ...createPackageManifest("sample.invalid-release", "1.0.0"),
      toolManifest: { allowedTools: ["fs.read"] },
      tools: [{ name: "fs.read", required: true, decision: "allow" }]
    };
    const response = await app.inject({ method: "POST", url: "/waggle/v1/packages", payload: invalidManifest });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().error, "invalid_agent_package");
    assert.ok(response.json().errors.some((error) => error.includes("protected tool")));

    const deprecatedRoutingResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages", payload: { ...createPackageManifest("sample.deprecated-routing", "1.0.0"), entrypointId: "default", memberId: "legacy-member", publicEntryId: "public-default" } });
    assert.equal(deprecatedRoutingResponse.statusCode, 409);
    assert.equal(deprecatedRoutingResponse.json().error, "invalid_agent_package");
    assert.ok(deprecatedRoutingResponse.json().errors.some((error) => error.includes("entrypointId/memberId")));

    const invalidRequestResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages", payload: { packageId: "sample.invalid-request" } });
    assert.equal(invalidRequestResponse.statusCode, 400);
    assert.equal(invalidRequestResponse.json().error, "invalid_agent_package_request");

    const invalidAuthorSourceResponse = await app.inject({ method: "POST", url: "/waggle/v1/packages", payload: { sourceFormat: "agent_package_author_sources" } });
    assert.equal(invalidAuthorSourceResponse.statusCode, 400);
    assert.equal(invalidAuthorSourceResponse.json().error, "invalid_agent_package_source");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

function createPrdProviderTool(name, effect = "read") {
  return {
    name,
    providerRef: "prd-provider",
    description: `${name} provider capability`,
    inputSchema: { type: "object", additionalProperties: true },
    outputSchema: { type: "object", additionalProperties: true },
    requiredScope: name,
    riskLevel: effect === "write" ? "medium" : "low",
    confirmationRequired: effect === "write",
    resourceScopes: ["prd"],
    implementationEndpoint: `/waggle/tools/${name}`,
    auditPolicy: "standard",
    timeoutMs: 1000,
    retryPolicy: { maxAttempts: 1 },
    effect,
    directBusinessWrite: false,
    toolProxyRequired: true,
    defaultDecision: effect === "write" ? "product_confirmation_required" : "allow",
    confirmationOwner: effect === "write" ? "product" : "none",
    agentCallable: true
  };
}

function createPrdProviderBundle(providerBaseUrl, enabledTools) {
  return {
    schemaVersion: "waggle.provider-bundle.v0.2",
    providerId: "prd-provider",
    version: "0.1.0",
    displayName: "PRD v1.5 Provider",
    metadata: { owner: "prd-test" },
    transport: {
      protocol: "http",
      baseUrl: providerBaseUrl,
      healthPath: "/health",
      capabilitiesResolvePath: "/waggle/capabilities/resolve",
      toolsInvokePath: "/waggle/tools",
      auth: { mode: "service_token", audience: "waggle-tool-proxy", credentialScope: "provider_transport_only" }
    },
    capabilities: {
      tools: enabledTools.map((toolName) => createPrdProviderTool(toolName)),
      contexts: [{
        key: "prd.current_snapshot",
        providerRef: "prd-provider",
        description: "Current PRD test product snapshot",
        type: "snapshot",
        outputSchemaRef: "prd.current_snapshot.v1",
        freshness: "run_start",
        redactionPolicyRef: "prd-provider.default",
        evidencePolicy: "store_ref_hash"
      }]
    },
    compatibility: { waggleProtocol: "0.7.x", providerSchema: "waggle.provider-bundle.v0.2" },
    riskDefaults: { read: "allow", propose: "allow", write: "product_confirmation_required", destructive: "deny" }
  };
}

function createPrdPackage(packageId, allowedProviderTools, providerRequirements) {
  const allowedTools = Array.from(new Set([...samplePackageManifest.toolManifest.allowedTools, ...allowedProviderTools]));
  return {
    ...createPackageManifest(packageId, samplePackageManifest.version),
    productId: "sample-product",
    productIntegrationId: "sample-product",
    agents: samplePackageManifest.agents.map((agent) => ({
      ...agent,
      policyOverlay: {
        ...agent.policyOverlay,
        allowedTools: Array.from(new Set([...(agent.policyOverlay?.allowedTools ?? []), ...allowedProviderTools]))
      }
    })),
    toolManifest: { ...samplePackageManifest.toolManifest, allowedTools },
    tools: [
      ...samplePackageManifest.tools,
      ...allowedProviderTools.map((name) => ({ name, required: providerRequirements.requiredTools?.includes(name) === true, decision: "allow", reason: "PRD provider surface user-facing test capability" }))
    ],
    providerRequirements: {
      agentPackageId: packageId,
      version: samplePackageManifest.version,
      ...providerRequirements
    }
  };
}
