import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compileRunPermissionBoundary } from "../packages/core/dist/permissions/run-permission-boundary.js";
import { PermissionDecision, ProtectedToolPatterns } from "../packages/core/dist/contracts/index.js";
import { isJsonRecord } from "../packages/core/dist/json/json-contract.js";
import { validateAgentPackageManifest } from "../packages/core/dist/registry/package-registry.js";
import { evaluateToolCall } from "../packages/core/dist/permissions/permission-guard.js";
import { indexTools, validateToolRegistry } from "../packages/core/dist/registry/tool-registry.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const manifest = readJson("../examples/sample-agent-package/agent.package.json");
const toolRegistry = readJson("../config/tool-registry.sample.json");
const toolIndex = indexTools(toolRegistry.tools);

function compileBoundary(compiledAt = new Date("2026-05-15T00:00:00.000Z")) {
  return compileRunPermissionBoundary({
    runId: "run_test_1",
    sessionId: "session_test_1",
    packageId: "sample.assistant",
    productId: "sample-product",
    workspaceId: "ws_test",
    actorUserId: "user_test",
    manifest,
    compiledAt
  });
}

test("sample tool registry and package manifest are valid", () => {
  assert.deepEqual(validateToolRegistry(toolRegistry.tools), []);
  assert.deepEqual(validateAgentPackageManifest(manifest, toolRegistry.tools), []);
});

test("JSON record guard rejects arrays as non-object records", () => {
  assert.equal(isJsonRecord({ key: "value" }), true);
  assert.equal(isJsonRecord(["not", "a", "record"]), false);
  assert.equal(isJsonRecord(null), false);
});

test("RunPermissionBoundary carries the complete run execution boundary", () => {
  const runPermissionBoundary = compileRunPermissionBoundary({
    runId: "run_test_boundary",
    sessionId: "session_test_boundary",
    packageId: "sample.assistant",
    productId: "sample-product",
    workspaceId: "ws_test",
    actorUserId: "user_test",
    manifest,
    environmentRef: "env_test_boundary",
    askTools: ["sample.commit_changes"],
    confirmationRules: [{ tool: "sample.commit_changes", target: "user", reason: "business write" }],
    sandboxRules: [{ scope: "run", profileRef: "high-risk-run-sandbox", reason: "business write" }],
    policyHash: "policy_hash_test",
    compiledAt: new Date("2026-05-15T00:00:00.000Z")
  });

  assert.equal(runPermissionBoundary.sessionId, "session_test_boundary");
  assert.equal(runPermissionBoundary.environmentRef, "env_test_boundary");
  assert.deepEqual(runPermissionBoundary.askTools, ["sample.commit_changes"]);
  assert.equal(runPermissionBoundary.confirmationRules[0]?.target, "user");
  assert.equal(runPermissionBoundary.sandboxRules[0]?.scope, "run");
  assert.equal(runPermissionBoundary.auditRequired, true);
  assert.equal(runPermissionBoundary.policyHash, "policy_hash_test");
});

test("package can call a whitelisted low-risk sample tool", () => {
  const runPermissionBoundary = compileBoundary();
  const result = evaluateToolCall({
    runPermissionBoundary,
    toolDefinition: toolIndex.get("sample.read"),
    request: {
      toolName: "sample.read",
      packageId: "sample.assistant",
      sessionId: "session_test_1",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.ALLOW);
});

test("protected host/system tool families are denied before execution", () => {
  const runPermissionBoundary = compileBoundary();
  const result = evaluateToolCall({
    runPermissionBoundary,
    toolDefinition: undefined,
    request: {
      toolName: "shell.exec",
      packageId: "sample.assistant",
      sessionId: "session_test_1",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "protected_tool_family");
});

test("all protected policy patterns deny representative tool names", () => {
  const runPermissionBoundary = compileBoundary();

  for (const protectedPattern of ProtectedToolPatterns) {
    const representativeToolName = protectedPattern.includes("*")
      ? protectedPattern.replace("*", "exec")
      : protectedPattern;

    const result = evaluateToolCall({
      runPermissionBoundary,
      toolDefinition: undefined,
      request: {
        toolName: representativeToolName,
        packageId: "sample.assistant",
        sessionId: "session_test_1",
        workspaceId: "ws_test"
      },
      now: new Date("2026-05-15T00:01:00.000Z")
    });

    assert.equal(result.decision, PermissionDecision.DENY, protectedPattern);
    assert.equal(result.reason, "protected_tool_family", protectedPattern);
  }
});

test("RunPermissionBoundary denies tools outside the package allowance", () => {
  const runPermissionBoundary = compileBoundary();
  const result = evaluateToolCall({
    runPermissionBoundary,
    toolDefinition: {
      name: "sample.unlisted",
      description: "Unlisted sample tool",
      inputSchema: { type: "object" },
      outputSchema: { type: "object" },
      requiredScope: "sample:unlisted",
      riskLevel: "low",
      confirmationRequired: false,
      resourceScopes: ["workspace"],
      implementationEndpoint: "product-tool-provider.sample.unlisted",
      auditPolicy: "summary",
      timeoutMs: 1000,
      retryPolicy: { maxAttempts: 1 },
      effect: "read",
      directBusinessWrite: false,
      toolProxyRequired: true
    },
    request: {
      toolName: "sample.unlisted",
      packageId: "sample.assistant",
      sessionId: "session_test_1",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "run_permission_boundary_missing_tool");
});

test("RunPermissionBoundary askTools force ask before tool execution", () => {
  const runPermissionBoundary = {
    ...compileBoundary(),
    askTools: ["sample.read"]
  };

  const result = evaluateToolCall({
    runPermissionBoundary,
    toolDefinition: toolIndex.get("sample.read"),
    request: {
      toolName: "sample.read",
      packageId: "sample.assistant",
      sessionId: "session_test_1",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.ASK);
  assert.equal(result.reason, "run_permission_boundary_requires_confirmation");
});

test("expired RunPermissionBoundary denies otherwise valid tool calls", () => {
  const runPermissionBoundary = compileBoundary(new Date("2026-05-15T00:00:00.000Z"));
  const result = evaluateToolCall({
    runPermissionBoundary,
    toolDefinition: toolIndex.get("sample.read"),
    request: {
      toolName: "sample.read",
      packageId: "sample.assistant",
      sessionId: "session_test_1",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:16:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "run_permission_boundary_expired");
});

test("high-risk tools require confirmation and return ask when explicitly allowed", () => {
  const runPermissionBoundary = {
    ...compileBoundary(),
    allowedTools: ["sample.commit_changes"],
    deniedTools: manifest.policy.deniedTools
  };

  const result = evaluateToolCall({
    runPermissionBoundary,
    toolDefinition: {
      name: "sample.commit_changes",
      description: "Commit sample changes through product confirmation",
      inputSchema: { type: "object" },
      outputSchema: { type: "object" },
      requiredScope: "sample:write",
      riskLevel: "high",
      confirmationRequired: true,
      resourceScopes: ["workspace"],
      implementationEndpoint: "product-tool-provider.sample.commit_changes",
      auditPolicy: "full_input_summary_output_summary",
      timeoutMs: 1000,
      retryPolicy: { maxAttempts: 1 },
      effect: "write",
      directBusinessWrite: false,
      idempotencyRequired: true,
      toolProxyRequired: true,
      productCredentialPolicy: "tool_proxy_injected"
    },
    request: {
      toolName: "sample.commit_changes",
      packageId: "sample.assistant",
      sessionId: "session_test_1",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.ASK);
  assert.equal(result.reason, "confirmation_required");
});

test("high-risk tools without confirmation policy are denied", () => {
  const runPermissionBoundary = {
    ...compileBoundary(),
    allowedTools: ["sample.unsafe_commit"],
    deniedTools: manifest.policy.deniedTools
  };

  const result = evaluateToolCall({
    runPermissionBoundary,
    toolDefinition: {
      name: "sample.unsafe_commit",
      description: "Unsafe sample commit",
      inputSchema: { type: "object" },
      outputSchema: { type: "object" },
      requiredScope: "sample:write",
      riskLevel: "high",
      confirmationRequired: false,
      resourceScopes: ["workspace"],
      implementationEndpoint: "product-tool-provider.sample.unsafe_commit",
      auditPolicy: "summary",
      timeoutMs: 1000,
      retryPolicy: { maxAttempts: 1 },
      effect: "write",
      directBusinessWrite: false,
      idempotencyRequired: true,
      toolProxyRequired: true,
      productCredentialPolicy: "tool_proxy_injected"
    },
    request: {
      toolName: "sample.unsafe_commit",
      packageId: "sample.assistant",
      sessionId: "session_test_1",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "high_risk_tool_requires_confirmation_policy");
});
