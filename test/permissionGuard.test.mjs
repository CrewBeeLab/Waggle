import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { issueCapabilityToken } from "../packages/core/dist/capability/capability-token.js";
import { PermissionDecision, ProtectedToolPatterns } from "../packages/core/dist/contracts/index.js";
import { isJsonRecord } from "../packages/core/dist/json/json-contract.js";
import { validateAgentPackageManifest } from "../packages/core/dist/registry/package-registry.js";
import { evaluateToolCall } from "../packages/core/dist/permissions/permission-guard.js";
import { indexTools, validateToolRegistry } from "../packages/core/dist/registry/tool-registry.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const manifest = readJson("../examples/sample-agent-package/agent.package.json");
const toolRegistry = readJson("../config/tool-registry.sample.v0.5.json");
const toolIndex = indexTools(toolRegistry.tools);

function issueToken(issuedAt = new Date("2026-05-15T00:00:00.000Z")) {
  return issueCapabilityToken({
    runId: "run_test_1",
    sessionId: "session_test_1",
    packageId: "sample.assistant",
    productId: "sample-product",
    workspaceId: "ws_test",
    actorUserId: "user_test",
    manifest,
    issuedAt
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

test("capability token carries the complete run execution boundary", () => {
  const capabilityToken = issueCapabilityToken({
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
    issuedAt: new Date("2026-05-15T00:00:00.000Z")
  });

  assert.equal(capabilityToken.sessionId, "session_test_boundary");
  assert.equal(capabilityToken.environmentRef, "env_test_boundary");
  assert.deepEqual(capabilityToken.askTools, ["sample.commit_changes"]);
  assert.equal(capabilityToken.confirmationRules[0]?.target, "user");
  assert.equal(capabilityToken.sandboxRules[0]?.scope, "run");
  assert.equal(capabilityToken.auditRequired, true);
  assert.equal(capabilityToken.policyHash, "policy_hash_test");
});

test("package can call a whitelisted low-risk sample tool", () => {
  const capabilityToken = issueToken();
  const result = evaluateToolCall({
    capabilityToken,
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
  const capabilityToken = issueToken();
  const result = evaluateToolCall({
    capabilityToken,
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
  const capabilityToken = issueToken();

  for (const protectedPattern of ProtectedToolPatterns) {
    const representativeToolName = protectedPattern.includes("*")
      ? protectedPattern.replace("*", "exec")
      : protectedPattern;

    const result = evaluateToolCall({
      capabilityToken,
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

test("capability token denies tools outside the package allowance", () => {
  const capabilityToken = issueToken();
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: {
      name: "sample.unlisted",
      version: "0.5.0",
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
      directBusinessWrite: false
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
  assert.equal(result.reason, "capability_token_missing_tool");
});

test("expired capability tokens deny otherwise valid tool calls", () => {
  const capabilityToken = issueToken(new Date("2026-05-15T00:00:00.000Z"));
  const result = evaluateToolCall({
    capabilityToken,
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
  assert.equal(result.reason, "capability_token_expired");
});

test("high-risk tools require confirmation and return ask when explicitly allowed", () => {
  const capabilityToken = {
    ...issueToken(),
    allowedTools: ["sample.commit_changes"],
    deniedTools: manifest.policy.deniedTools
  };

  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: {
      name: "sample.commit_changes",
      version: "0.5.0",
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
      directBusinessWrite: true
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
  const capabilityToken = {
    ...issueToken(),
    allowedTools: ["sample.unsafe_commit"],
    deniedTools: manifest.policy.deniedTools
  };

  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: {
      name: "sample.unsafe_commit",
      version: "0.5.0",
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
      directBusinessWrite: false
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
