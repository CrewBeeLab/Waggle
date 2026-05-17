import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { issueCapabilityToken } from "../packages/core/dist/capability/capability-token.js";
import { PermissionDecision, ProtectedToolPatterns } from "../packages/core/dist/contracts/index.js";
import { validateAgentPackageManifest } from "../packages/core/dist/registry/package-registry.js";
import { evaluateToolCall } from "../packages/core/dist/permissions/permission-guard.js";
import { indexTools, validateToolRegistry } from "../packages/core/dist/registry/tool-registry.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const manifest = readJson("../examples/sample-agent-package/agent.package.json");
const toolRegistry = readJson("../config/tool-registry.sample.v0.4.json");
const toolIndex = indexTools(toolRegistry.tools);

function issueToken(mode, issuedAt = new Date("2026-05-15T00:00:00.000Z")) {
  return issueCapabilityToken({
    runId: "run_test_1",
    agentId: "sample-agent",
    productId: "sample-product",
    mode,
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

test("assistant mode can call a whitelisted low-risk sample tool", () => {
  const capabilityToken = issueToken("assistant");
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: toolIndex.get("sample.read"),
    request: {
      toolName: "sample.read",
      agentId: "sample-agent",
      mode: "assistant",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.ALLOW);
});

test("protected host/system tool families are denied before execution", () => {
  const capabilityToken = issueToken("assistant");
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: undefined,
    request: {
      toolName: "shell.exec",
      agentId: "sample-agent",
      mode: "assistant",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "protected_tool_family");
});

test("all protected policy patterns deny representative tool names", () => {
  const capabilityToken = issueToken("assistant");

  for (const protectedPattern of ProtectedToolPatterns) {
    const representativeToolName = protectedPattern.includes("*")
      ? protectedPattern.replace("*", "exec")
      : protectedPattern;

    const result = evaluateToolCall({
      capabilityToken,
      toolDefinition: undefined,
      request: {
        toolName: representativeToolName,
        agentId: "sample-agent",
        mode: "assistant",
        workspaceId: "ws_test"
      },
      now: new Date("2026-05-15T00:01:00.000Z")
    });

    assert.equal(result.decision, PermissionDecision.DENY, protectedPattern);
    assert.equal(result.reason, "protected_tool_family", protectedPattern);
  }
});

test("capability token denies tools outside the selected mode", () => {
  const capabilityToken = issueToken("assistant");
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: {
      name: "sample.unlisted",
      version: "0.4.0",
      requiredScope: "sample:unlisted",
      riskLevel: "low",
      confirmationRequired: false,
      allowedAgents: ["sample-agent"],
      allowedModes: ["assistant"],
      implementationEndpoint: "product-tool-provider.sample.unlisted",
      directBusinessWrite: false
    },
    request: {
      toolName: "sample.unlisted",
      agentId: "sample-agent",
      mode: "assistant",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "capability_token_missing_tool");
});

test("expired capability tokens deny otherwise valid tool calls", () => {
  const capabilityToken = issueToken("assistant", new Date("2026-05-15T00:00:00.000Z"));
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: toolIndex.get("sample.read"),
    request: {
      toolName: "sample.read",
      agentId: "sample-agent",
      mode: "assistant",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:16:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "capability_token_expired");
});

test("high-risk tools require confirmation and return ask when explicitly allowed", () => {
  const capabilityToken = {
    ...issueToken("assistant"),
    allowedTools: ["sample.commit_changes"],
    deniedTools: manifest.policy.deniedTools
  };

  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: {
      name: "sample.commit_changes",
      version: "0.4.0",
      requiredScope: "sample:write",
      riskLevel: "high",
      confirmationRequired: true,
      allowedAgents: ["sample-agent"],
      allowedModes: ["assistant"],
      implementationEndpoint: "product-tool-provider.sample.commit_changes",
      directBusinessWrite: true
    },
    request: {
      toolName: "sample.commit_changes",
      agentId: "sample-agent",
      mode: "assistant",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.ASK);
  assert.equal(result.reason, "confirmation_required");
});

test("high-risk tools without confirmation policy are denied", () => {
  const capabilityToken = {
    ...issueToken("assistant"),
    allowedTools: ["sample.unsafe_commit"],
    deniedTools: manifest.policy.deniedTools
  };

  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: {
      name: "sample.unsafe_commit",
      version: "0.4.0",
      requiredScope: "sample:write",
      riskLevel: "high",
      confirmationRequired: false,
      allowedAgents: ["sample-agent"],
      allowedModes: ["assistant"],
      implementationEndpoint: "product-tool-provider.sample.unsafe_commit",
      directBusinessWrite: false
    },
    request: {
      toolName: "sample.unsafe_commit",
      agentId: "sample-agent",
      mode: "assistant",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "high_risk_tool_requires_confirmation_policy");
});
