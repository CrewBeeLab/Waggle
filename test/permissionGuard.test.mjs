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

const manifest = readJson("../examples/planbee-agent/agent.package.json");
const toolRegistry = readJson("../config/tools.planbee.v0.3.json");
const toolIndex = indexTools(toolRegistry.tools);

function issueToken(mode, issuedAt = new Date("2026-05-15T00:00:00.000Z")) {
  return issueCapabilityToken({
    runId: "run_test_1",
    agentId: "planbee-agent",
    mode,
    workspaceId: "ws_test",
    actorUserId: "user_test",
    manifest,
    issuedAt
  });
}

test("PlanBee tool registry and package manifest are valid", () => {
  assert.deepEqual(validateToolRegistry(toolRegistry.tools), []);
  assert.deepEqual(validateAgentPackageManifest(manifest, toolRegistry.tools), []);
});

test("todo_manager can call a whitelisted low-risk PlanBee tool", () => {
  const capabilityToken = issueToken("todo_manager");
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: toolIndex.get("todos.search"),
    request: {
      toolName: "todos.search",
      agentId: "planbee-agent",
      mode: "todo_manager",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.ALLOW);
});

test("protected host/system tool families are denied before execution", () => {
  const capabilityToken = issueToken("todo_manager");
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: undefined,
    request: {
      toolName: "shell.exec",
      agentId: "planbee-agent",
      mode: "todo_manager",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "protected_tool_family");
});

test("all protected policy patterns deny representative tool names", () => {
  const capabilityToken = issueToken("todo_manager");

  for (const protectedPattern of ProtectedToolPatterns) {
    const representativeToolName = protectedPattern.includes("*")
      ? protectedPattern.replace("*", "exec")
      : protectedPattern;

    const result = evaluateToolCall({
      capabilityToken,
      toolDefinition: undefined,
      request: {
        toolName: representativeToolName,
        agentId: "planbee-agent",
        mode: "todo_manager",
        workspaceId: "ws_test"
      },
      now: new Date("2026-05-15T00:01:00.000Z")
    });

    assert.equal(result.decision, PermissionDecision.DENY, protectedPattern);
    assert.equal(result.reason, "protected_tool_family", protectedPattern);
  }
});

test("decision_council cannot call Todo or ActionPlan tools", () => {
  const capabilityToken = issueToken("decision_council");
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: toolIndex.get("action_plans.create"),
    request: {
      toolName: "action_plans.create",
      agentId: "planbee-agent",
      mode: "decision_council",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "capability_token_missing_tool");
});

test("expired capability tokens deny otherwise valid tool calls", () => {
  const capabilityToken = issueToken("todo_manager", new Date("2026-05-15T00:00:00.000Z"));
  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: toolIndex.get("todos.search"),
    request: {
      toolName: "todos.search",
      agentId: "planbee-agent",
      mode: "todo_manager",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:16:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "capability_token_expired");
});

test("high-risk tools require confirmation and return ask when explicitly allowed", () => {
  const capabilityToken = {
    ...issueToken("todo_manager"),
    allowedTools: ["todos.commit_changes"],
    deniedTools: manifest.policy.deniedTools
  };

  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: {
      name: "todos.commit_changes",
      version: "0.3.0",
      requiredScope: "todos:write",
      riskLevel: "high",
      confirmationRequired: true,
      allowedAgents: ["planbee-agent"],
      allowedModes: ["todo_manager"],
      implementationEndpoint: "planbee.internal.tools.todos.commit_changes",
      directBusinessWrite: true
    },
    request: {
      toolName: "todos.commit_changes",
      agentId: "planbee-agent",
      mode: "todo_manager",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.ASK);
  assert.equal(result.reason, "confirmation_required");
});

test("high-risk tools without confirmation policy are denied", () => {
  const capabilityToken = {
    ...issueToken("todo_manager"),
    allowedTools: ["todos.unsafe_commit"],
    deniedTools: manifest.policy.deniedTools
  };

  const result = evaluateToolCall({
    capabilityToken,
    toolDefinition: {
      name: "todos.unsafe_commit",
      version: "0.3.0",
      requiredScope: "todos:write",
      riskLevel: "high",
      confirmationRequired: false,
      allowedAgents: ["planbee-agent"],
      allowedModes: ["todo_manager"],
      implementationEndpoint: "planbee.internal.tools.todos.unsafe_commit",
      directBusinessWrite: false
    },
    request: {
      toolName: "todos.unsafe_commit",
      agentId: "planbee-agent",
      mode: "todo_manager",
      workspaceId: "ws_test"
    },
    now: new Date("2026-05-15T00:01:00.000Z")
  });

  assert.equal(result.decision, PermissionDecision.DENY);
  assert.equal(result.reason, "high_risk_tool_requires_confirmation_policy");
});
