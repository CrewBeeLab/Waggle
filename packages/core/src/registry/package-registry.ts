import type { ToolDefinition } from "@crewbeelab/waggle-protocol";
import { ProtectedToolPatterns, RequiredTraceEvents } from "../contracts/index.js";
import { isJsonRecord, readStringArray } from "../json/json-contract.js";
import { isGovernedBuiltinShellToolDefinition, isProtectedTool, indexTools } from "./tool-registry.js";

export function allowedToolsForPackage(manifest: unknown): string[] {
  const manifestRecord = isJsonRecord(manifest) ? manifest : undefined;
  const toolManifest = isJsonRecord(manifestRecord?.toolManifest) ? manifestRecord.toolManifest : undefined;
  return readStringArray(toolManifest?.allowedTools) ?? [];
}

export function validateAgentPackageManifest(manifest: unknown, toolDefinitions: readonly ToolDefinition[]): string[] {
  const errors: string[] = [];
  const toolIndex = indexTools(toolDefinitions);
  const manifestRecord = isJsonRecord(manifest) ? manifest : undefined;

  if (manifestRecord?.kind !== "AgentPackage") {
    errors.push("manifest.kind must be AgentPackage");
  }

  if (typeof manifestRecord?.packageId !== "string" || manifestRecord.packageId.length === 0) {
    errors.push("manifest.packageId must be a non-empty string");
  }

  if (typeof manifestRecord?.id !== "string" || manifestRecord.id.length === 0) {
    errors.push("manifest.id must be a non-empty string");
  }

  if (typeof manifestRecord?.packageId === "string" && typeof manifestRecord?.id === "string" && manifestRecord.packageId !== manifestRecord.id) {
    errors.push("manifest.packageId must match manifest.id");
  }

  if (typeof manifestRecord?.version !== "string" || manifestRecord.version.length === 0) {
    errors.push("manifest.version must be a non-empty string");
  }

  const toolManifest = isJsonRecord(manifestRecord?.toolManifest) ? manifestRecord.toolManifest : undefined;
  const allowedTools = readStringArray(toolManifest?.allowedTools);
  if (!allowedTools || allowedTools.length === 0) {
    errors.push("manifest.toolManifest.allowedTools must be a non-empty array");
  }

  if ("mode" in (manifestRecord ?? {}) || "entrypointId" in (manifestRecord ?? {}) || "publicEntryId" in (manifestRecord ?? {}) || "memberId" in (manifestRecord ?? {}) || "allowedAgents" in (manifestRecord ?? {}) || "allowedModes" in (manifestRecord ?? {})) {
    errors.push("AgentPackage must not use mode, entrypointId/memberId, or allowedAgents/allowedModes routing");
  }

  validateAgentDefinitions(manifestRecord, allowedTools ?? [], errors);

  for (const toolName of allowedTools ?? []) {
    const toolDefinition = toolIndex.get(toolName);
    if (isProtectedTool(toolName) && !isGovernedBuiltinShellToolDefinition(toolDefinition)) {
      errors.push(`manifest allows protected tool: ${toolName}`);
    }

    if (!toolIndex.has(toolName)) {
      errors.push(`manifest allows unknown tool: ${toolName}`);
    }
  }

  const policy = isJsonRecord(manifestRecord?.policy) ? manifestRecord.policy : undefined;
  const deniedTools = readStringArray(policy?.deniedTools);
  const allowsGovernedShell = (allowedTools ?? []).some((toolName) => toolName === "shell.exec" && isGovernedBuiltinShellToolDefinition(toolIndex.get(toolName)));
  if (!deniedTools) {
    errors.push("manifest.policy.deniedTools must be an array");
  } else {
    for (const pattern of ProtectedToolPatterns) {
      if (pattern === "shell.*" && allowsGovernedShell) {
        continue;
      }
      if (!deniedTools.includes(pattern)) {
        errors.push(`manifest.policy.deniedTools must include protected pattern: ${pattern}`);
      }
    }
  }

  if (policy?.defaultDecision !== "deny") {
    errors.push("manifest.policy.defaultDecision must be deny");
  }

  if (policy?.noSelfModification !== true) {
    errors.push("manifest.policy.noSelfModification must be true");
  }

  if (policy?.requiresUserConfirmationForBusinessWrites !== true) {
    errors.push("manifest.policy.requiresUserConfirmationForBusinessWrites must be true");
  }

  if (policy?.longTermMemoryWrites !== "proposal_only") {
    errors.push("manifest.policy.longTermMemoryWrites must be proposal_only");
  }

  for (const toolName of allowedTools ?? []) {
    const toolDefinition = toolIndex.get(toolName);
    if (!toolDefinition) {
      continue;
    }

    if (toolDefinition.directBusinessWrite === true) {
      errors.push(`manifest allows direct business write tool: ${toolName}`);
    }
  }

  const traceEvents = readStringArray(manifestRecord?.traceEvents) ?? [];
  for (const eventName of RequiredTraceEvents) {
    if (!traceEvents.includes(eventName)) {
      errors.push(`manifest.traceEvents must include ${eventName}`);
    }
  }

  return errors;
}

function validateAgentDefinitions(manifestRecord: Record<string, unknown> | undefined, allowedTools: readonly string[], errors: string[]): void {
  const defaultAgentId = typeof manifestRecord?.defaultAgentId === "string" && manifestRecord.defaultAgentId.length > 0 ? manifestRecord.defaultAgentId : undefined;
  if (defaultAgentId === undefined) errors.push("manifest.defaultAgentId must be a non-empty string");
  const agents = Array.isArray(manifestRecord?.agents) ? manifestRecord.agents : undefined;
  if (agents === undefined || agents.length === 0) {
    errors.push("manifest.agents must be a non-empty array");
    return;
  }
  const ids = new Set<string>();
  const packageAllowedTools = new Set(allowedTools);
  for (const value of agents) {
    if (!isJsonRecord(value)) {
      errors.push("manifest.agents items must be objects");
      continue;
    }
    const agentId = typeof value.agentId === "string" && value.agentId.length > 0 ? value.agentId : undefined;
    if (agentId === undefined) {
      errors.push("manifest.agents[].agentId must be a non-empty string");
      continue;
    }
    if (ids.has(agentId)) errors.push(`manifest.agents duplicate agentId: ${agentId}`);
    ids.add(agentId);
    if (typeof value.displayName !== "string" || value.displayName.length === 0) errors.push(`manifest.agents[${agentId}].displayName must be a non-empty string`);
    const runnable = isJsonRecord(value.runnable) ? value.runnable : undefined;
    if (runnable !== undefined && typeof runnable.fromRunRequest !== "boolean") errors.push(`manifest.agents[${agentId}].runnable.fromRunRequest must be boolean`);
    const policyOverlay = isJsonRecord(value.policyOverlay) ? value.policyOverlay : undefined;
    for (const toolName of readStringArray(policyOverlay?.allowedTools) ?? []) {
      if (!packageAllowedTools.has(toolName)) errors.push(`manifest.agents[${agentId}].policyOverlay.allowedTools exceeds package toolManifest: ${toolName}`);
    }
    const delegation = isJsonRecord(value.delegation) ? value.delegation : undefined;
    for (const delegatedAgentId of readStringArray(delegation?.canDelegateTo) ?? []) {
      if (!agents.some((candidate) => isJsonRecord(candidate) && candidate.agentId === delegatedAgentId)) errors.push(`manifest.agents[${agentId}].delegation.canDelegateTo unknown agentId: ${delegatedAgentId}`);
    }
    for (const delegatorAgentId of readStringArray(delegation?.canBeDelegatedBy) ?? []) {
      if (!agents.some((candidate) => isJsonRecord(candidate) && candidate.agentId === delegatorAgentId)) errors.push(`manifest.agents[${agentId}].delegation.canBeDelegatedBy unknown agentId: ${delegatorAgentId}`);
    }
  }
  if (defaultAgentId !== undefined && !ids.has(defaultAgentId)) errors.push(`manifest.defaultAgentId does not reference an agent: ${defaultAgentId}`);
  const defaultAgent = agents.find((candidate) => isJsonRecord(candidate) && candidate.agentId === defaultAgentId);
  const defaultRunnable = isJsonRecord(defaultAgent) && isJsonRecord(defaultAgent.runnable) ? defaultAgent.runnable.fromRunRequest : undefined;
  if (defaultAgentId !== undefined && defaultAgent !== undefined && defaultRunnable !== true) errors.push(`manifest.defaultAgentId must reference an externally runnable agent: ${defaultAgentId}`);
}
