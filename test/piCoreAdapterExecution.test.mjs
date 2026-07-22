import assert from "node:assert/strict";
import { test } from "node:test";
import { PiCoreAdapter, extractTerminalAssistantFailure, formatRuntimeToolResultForModel, resolvePiModelExecutionSettings, toPiCoreToolResult } from "../packages/runtime-pi/dist/index.js";

test("PI tool results expose the governed structured output to the model", () => {
  const result = {
    status: "ok",
    output: { ok: true, stdout: "RANDOM_STDOUT_MARKER_7f92\n", stderr: "", exitCode: 0, timedOut: false, truncated: false },
    auditRef: "audit_structured_tool_result",
    traceRef: "trace_structured_tool_result",
    llmSummary: "generic acknowledgement that must not replace output",
    redactedDetails: { toolName: "shell.exec" }
  };
  const modelPayload = JSON.parse(formatRuntimeToolResultForModel(result, "shell.exec"));
  assert.equal(modelPayload.toolName, "shell.exec");
  assert.equal(modelPayload.output.stdout, "RANDOM_STDOUT_MARKER_7f92\n");
  assert.equal(modelPayload.output.exitCode, 0);
  assert.deepEqual(JSON.parse(toPiCoreToolResult(result).content[0].text).output, result.output);
});

test("PI execution consumes governed model settings and fails closed on truncated output", () => {
  const settings = resolvePiModelExecutionSettings({
    gateway: "waggle_model_gateway",
    source: "run_model_surface",
    providerId: "zai",
    model: "glm-5.2",
    thinkingLevel: "medium",
    settings: { temperature: 0.2, maxOutputTokens: 4096, reasoningEffort: "low" },
    rawProviderKeysAvailableToRunner: false
  }, 131_072);
  assert.deepEqual(settings, { temperature: 0.2, maxTokens: 4096, reasoning: "low" });
  assert.deepEqual(resolvePiModelExecutionSettings({
    gateway: "waggle_model_gateway",
    source: "run_model_surface",
    providerId: "zai",
    model: "glm-5.2",
    thinkingLevel: "medium",
    settings: { maxOutputTokens: 200_000, reasoningEffort: "none" },
    rawProviderKeysAvailableToRunner: false
  }, 131_072), { maxTokens: 131_072 });
  assert.deepEqual(extractTerminalAssistantFailure([{ role: "assistant", content: [], stopReason: "length" }]), {
    status: "failed",
    error: "model_output_limit_reached"
  });
});

test("PiCoreAdapter executes the real PI core loop through Waggle tool boundary", async () => {
  const events = [];
  const toolCalls = [];
  const adapter = new PiCoreAdapter({
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    contextPackager: "Waggle Context Packager",
    modelGateway: "Waggle Model Gateway"
  });

  const result = await adapter.execute({
    runId: "run_pi_core_unit_1",
    sessionId: "session_pi_core_unit_1",
    packageId: "sample.assistant",
    packageVersion: "0.7.0",
    productId: "sample-product",
    workspaceId: "workspace_pi_core_unit_1",
    actorUserId: "user_pi_core_unit_1",
    prompt: "Use the governed sample tool",
    systemPrompt: "You are a governed Waggle test agent.",
    contextMessages: [],
    packageBundle: { packageId: "sample.assistant" },
    allowedTools: [
      {
        name: "sample.read",
        description: "Read sample data",
        namespace: "sample",
        inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" }, limit: { type: "integer" } } },
        outputSchema: { type: "object", required: ["matches"], properties: { matches: { type: "array" } } },
        implementationType: "product_api",
        endpoint: "/internal/agent-tools/sample.read",
        riskLevel: "low",
        confirmationRequired: false,
        effect: "read",
        directBusinessWrite: false,
        idempotencyRequired: false,
        sandboxRequirement: "none"
      }
    ],
    runPermissionBoundary: {
      kind: "RunPermissionBoundary",
      boundaryId: "rpb_pi_core_unit_1",
      runId: "run_pi_core_unit_1",
      sessionId: "session_pi_core_unit_1",
      packageId: "sample.assistant",
      productId: "sample-product",
      workspaceId: "workspace_pi_core_unit_1",
      actorUserId: "user_pi_core_unit_1",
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
      runRoot: "/waggle/runs/run_pi_core_unit_1",
      cwd: "/waggle/runs/run_pi_core_unit_1/workspace",
      agentDir: "/waggle/runs/run_pi_core_unit_1/agent",
      scratchDir: "/waggle/runs/run_pi_core_unit_1/scratch",
      packageDir: "/waggle/runs/run_pi_core_unit_1/package",
      contextDir: "/waggle/runs/run_pi_core_unit_1/context",
      filesystem: "ephemeral_readonly_root"
    },
    model: { gateway: "waggle_model_gateway", providerId: "local_faux", model: "local-deterministic-runtime", source: "run_request", rawProviderKeysAvailableToRunner: false },
    eventSink: {
      emit: async (event) => {
        events.push(event);
      }
    },
    toolExecutor: {
      execute: async (input) => {
        toolCalls.push(input);
        return {
          status: "error",
          reason: "invalid_unified_diff",
          output: { error: "invalid_unified_diff" },
          auditRef: "audit_pi_core_unit_1",
          traceRef: "trace_pi_core_unit_1",
          llmSummary: "sample.read returned one match",
          redactedDetails: { matches: 1 }
        };
      }
    }
  });

  assert.equal(result.status, "completed");
  assert.match(result.finalText, /PI core loop completed run run_pi_core_unit_1/);
  assert.equal(toolCalls.length, 1);
  assert.equal(toolCalls[0].toolName, "sample.read");
  assert.equal(toolCalls[0].runPermissionBoundary.boundaryId, "rpb_pi_core_unit_1");
  assert.ok(events.some((event) => event.type === "pi.agent_start"));
  assert.ok(events.some((event) => event.type === "pi.tool_execution_start"));
  assert.ok(events.some((event) => event.type === "pi.tool_execution_end" && event.payload.isError === true));
  assert.ok(events.some((event) => event.type === "pi.agent_end"));
});
