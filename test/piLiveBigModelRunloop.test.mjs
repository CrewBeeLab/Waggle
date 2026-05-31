import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { EnvironmentPiModelGateway, PiCoreAdapter } from "../packages/runtime-pi/dist/index.js";

const tokenFileUrl = new URL("../../.local/zai_token", import.meta.url);
const liveSkipReason = resolveLiveSkipReason();

test("live BigModel GLM runloop streams system prompt and context", { skip: liveSkipReason, timeout: 180_000 }, async () => {
  const token = readLiveToken();
  const events = [];
  const toolCalls = [];
  const adapter = new PiCoreAdapter({
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    contextPackager: "Waggle Context Packager",
    modelGateway: "Waggle Model Gateway",
    modelGatewayClient: new EnvironmentPiModelGateway({ env: { ZAI_API_KEY: token } })
  });

  const result = await executeLiveRunWithRetry(() => adapter.execute({
    runId: "run_live_bigmodel_glm_1",
    sessionId: "session_live_bigmodel_glm_1",
    packageId: "sample.assistant",
    packageVersion: "0.7.0",
    productId: "sample-product",
    workspaceId: "workspace_live_bigmodel_glm_1",
    actorUserId: "user_live_bigmodel_glm_1",
    prompt: "Reply with a concise final answer that includes the exact system sentinel and context sentinel you received.",
    systemPrompt: "You are a Waggle live runloop smoke-test agent. System sentinel: WAGGLE_SYSTEM_SENTINEL. Never ask for raw credentials.",
    contextMessages: [
      { role: "user", content: "Context sentinel: WAGGLE_CONTEXT_SENTINEL. This verifies packed context reaches the live LLM call." }
    ],
    packageBundle: { packageId: "sample.assistant", liveSmoke: true },
    allowedTools: [],
    runPermissionBoundary: {
      kind: "RunPermissionBoundary",
      boundaryId: "rpb_live_bigmodel_glm_1",
      runId: "run_live_bigmodel_glm_1",
      sessionId: "session_live_bigmodel_glm_1",
      packageId: "sample.assistant",
      productId: "sample-product",
      workspaceId: "workspace_live_bigmodel_glm_1",
      actorUserId: "user_live_bigmodel_glm_1",
      allowedTools: ["sample.read"],
      askTools: [],
      deniedTools: [],
      expiresAt: "2999-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      policyHash: "policy_hash",
      toolSchemaHash: "tool_schema_hash",
      packageHash: "package_hash",
      boundaryHash: "boundary_hash"
    },
    sandbox: {
      runRoot: "/waggle/runs/run_live_bigmodel_glm_1",
      cwd: "/waggle/runs/run_live_bigmodel_glm_1/workspace",
      agentDir: "/waggle/runs/run_live_bigmodel_glm_1/agent",
      scratchDir: "/waggle/runs/run_live_bigmodel_glm_1/scratch",
      packageDir: "/waggle/runs/run_live_bigmodel_glm_1/package",
      contextDir: "/waggle/runs/run_live_bigmodel_glm_1/context",
      filesystem: "ephemeral_readonly_root"
    },
    model: {
      gateway: "waggle_model_gateway",
      source: "run_request",
      providerId: "zai",
      model: "glm-5.1",
      baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
      credentialRef: { kind: "env", ref: "ZAI_API_KEY" },
      thinkingLevel: "medium",
      rawProviderKeysAvailableToRunner: false
    },
    eventSink: {
      emit: async (event) => {
        events.push(event);
      }
    },
    toolExecutor: {
      execute: async (input) => {
        toolCalls.push(input);
        return {
          status: "ok",
          output: { matches: [{ id: "live_record_1", title: "Live BigModel runloop evidence" }] },
          auditRef: "audit_live_bigmodel_glm_1",
          traceRef: "trace_live_bigmodel_glm_1",
          llmSummary: "sample.read returned live_record_1",
          redactedDetails: { matches: 1 }
        };
      }
    }
  }), events, toolCalls, ({ result }) => result.status === "completed");

  assert.equal(result.status, "completed", result.error);
  assert.ok(typeof result.finalText === "string" && result.finalText.length > 0);
  assert.match(result.finalText, /WAGGLE_SYSTEM_SENTINEL/);
  assert.match(result.finalText, /WAGGLE_CONTEXT_SENTINEL/);
  assert.equal(toolCalls.length, 0);
  assert.ok(events.some((event) => event.type === "pi.agent_start"));
  assert.ok(events.some((event) => event.type === "pi.message_delta" || event.type === "pi.message_end"));
  assert.ok(events.some((event) => event.type === "pi.agent_end"));
});

test("live BigModel GLM runloop attempts a governed prompt-driven tool call", { skip: liveSkipReason, timeout: 180_000 }, async () => {
  const token = readLiveToken();
  const events = [];
  const toolCalls = [];
  const adapter = new PiCoreAdapter({
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    contextPackager: "Waggle Context Packager",
    modelGateway: "Waggle Model Gateway",
    modelGatewayClient: new EnvironmentPiModelGateway({ env: { ZAI_API_KEY: token } })
  });

  const result = await executeLiveRunWithRetry(() => adapter.execute({
    runId: "run_live_bigmodel_tool_1",
    sessionId: "session_live_bigmodel_tool_1",
    packageId: "sample.assistant",
    packageVersion: "0.7.0",
    productId: "sample-product",
    workspaceId: "workspace_live_bigmodel_tool_1",
    actorUserId: "user_live_bigmodel_tool_1",
    prompt: "Use the available sample.read tool exactly once with query='live tool verification' and limit=1. After the tool result, answer with the returned record id.",
    systemPrompt: "You are a Waggle live tool-call smoke-test agent. You must use the governed tool before final answer. Never ask for raw credentials.",
    contextMessages: [{ role: "user", content: "Context: tool calls must go through Waggle RuntimeToolExecutor and RunPermissionBoundary." }],
    packageBundle: { packageId: "sample.assistant", liveSmoke: true },
    allowedTools: [sampleReadToolDefinition()],
    runPermissionBoundary: liveRunPermissionBoundary("run_live_bigmodel_tool_1", "session_live_bigmodel_tool_1", "rpb_live_bigmodel_tool_1", ["sample.read"]),
    sandbox: liveSandbox("run_live_bigmodel_tool_1"),
    model: liveBigModelSelection("run_request", "off"),
    eventSink: { emit: async (event) => events.push(event) },
    toolExecutor: {
      execute: async (input) => {
        toolCalls.push(input);
        return {
          status: "ok",
          output: { matches: [{ id: "live_record_1", title: "Live BigModel runloop evidence" }] },
          auditRef: "audit_live_bigmodel_tool_1",
          traceRef: "trace_live_bigmodel_tool_1",
          llmSummary: "sample.read returned live_record_1",
          redactedDetails: { matches: 1 }
        };
      }
    }
  }), events, toolCalls, ({ result, toolCalls }) => result.status === "completed" && toolCalls.length > 0);

  if (result.status === "failed" && isKnownBigModelToolsBlocker(result.error)) {
    assert.equal(toolCalls.length, 0);
    console.warn(`BigModel live tool-call blocked by provider: ${redactProviderError(result.error)}`);
    return;
  }

  assert.equal(result.status, "completed", result.error);
  assert.ok(toolCalls.length >= 1, "expected the live model to request sample.read through PI tool-calling");
  assert.equal(toolCalls[0].toolName, "sample.read");
  assert.equal(toolCalls[0].runPermissionBoundary.boundaryId, "rpb_live_bigmodel_tool_1");
  assert.ok(events.some((event) => event.type === "pi.tool_execution_start"));
  assert.ok(events.some((event) => event.type === "pi.tool_execution_end"));
  assert.ok(events.some((event) => event.type === "pi.agent_end"));
});

function readLiveToken() {
  if (typeof process.env.ZAI_API_KEY === "string" && process.env.ZAI_API_KEY.length > 0) {
    return process.env.ZAI_API_KEY;
  }
  if (existsSync(tokenFileUrl)) {
    return readFileSync(tokenFileUrl, "utf8").trim();
  }
  throw new Error("Live BigModel test requires ZAI_API_KEY or .local/zai_token");
}

async function executeLiveRunWithRetry(execute, events, toolCalls, isAcceptable) {
  let lastResult;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    events.length = 0;
    toolCalls.length = 0;
    lastResult = await execute();
    if (isAcceptable({ result: lastResult, events, toolCalls }) || (!isRetryableLiveProviderError(lastResult.error) && lastResult.status !== "completed") || attempt === 5) {
      return lastResult;
    }
    await delay(1_000 * attempt);
  }
  return lastResult;
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function isRetryableLiveProviderError(error) {
  return typeof error === "string" && (/\b5\d\d\b/.test(error) || /network|timeout|temporar|稍后重试|网络错误/i.test(error));
}

function isKnownBigModelToolsBlocker(error) {
  return typeof error === "string" && /\b500\b|code["':\s]+1234|网络错误|try again later|稍后重试/i.test(error);
}

function redactProviderError(error) {
  return typeof error === "string" ? error.replace(/[A-Za-z0-9_-]{24,}/g, "[redacted-provider-id]") : "unknown_provider_error";
}

function liveBigModelSelection(source, thinkingLevel = "medium") {
  return {
    gateway: "waggle_model_gateway",
    source,
    providerId: "zai",
    model: "glm-5.1",
    baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
    credentialRef: { kind: "env", ref: "ZAI_API_KEY" },
    thinkingLevel,
    rawProviderKeysAvailableToRunner: false
  };
}

function liveRunPermissionBoundary(runId, sessionId, boundaryId, allowedTools) {
  return {
    kind: "RunPermissionBoundary",
    boundaryId,
    runId,
    sessionId,
    packageId: "sample.assistant",
    productId: "sample-product",
    workspaceId: runId.replace("run_", "workspace_"),
    actorUserId: runId.replace("run_", "user_"),
    allowedTools,
    askTools: [],
    deniedTools: ["shell.*", "model_provider.*"],
    expiresAt: "2999-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    policyHash: "policy_hash",
    toolSchemaHash: "tool_schema_hash",
    packageHash: "package_hash",
    boundaryHash: "boundary_hash"
  };
}

function liveSandbox(runId) {
  return {
    runRoot: `/waggle/runs/${runId}`,
    cwd: `/waggle/runs/${runId}/workspace`,
    agentDir: `/waggle/runs/${runId}/agent`,
    scratchDir: `/waggle/runs/${runId}/scratch`,
    packageDir: `/waggle/runs/${runId}/package`,
    contextDir: `/waggle/runs/${runId}/context`,
    filesystem: "ephemeral_readonly_root"
  };
}

function sampleReadToolDefinition() {
  return {
    name: "sample.read",
    description: "Read a deterministic sample record for live runloop verification",
    namespace: "sample",
    inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" }, limit: { type: "integer" } }, additionalProperties: false },
    outputSchema: { type: "object", required: ["matches"], properties: { matches: { type: "array" } } },
    implementationType: "product_api",
    endpoint: "/internal/agent-tools/sample.read",
    riskLevel: "low",
    confirmationRequired: false,
    effect: "read",
    directBusinessWrite: false,
    idempotencyRequired: false,
    sandboxRequirement: "none"
  };
}

function resolveLiveSkipReason() {
  if (process.env.WAGGLE_SKIP_LIVE_BIGMODEL_TESTS === "1") {
    return "WAGGLE_SKIP_LIVE_BIGMODEL_TESTS=1 skips live provider tests";
  }
  if (typeof process.env.ZAI_API_KEY === "string" && process.env.ZAI_API_KEY.length > 0) {
    return false;
  }
  if (existsSync(tokenFileUrl)) {
    return false;
  }
  return "missing ZAI_API_KEY or .local/zai_token for default live provider test";
}
