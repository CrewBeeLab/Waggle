import type { ToolDefinition } from "@crewbeelab/waggle-protocol";
import { ProtectedToolPatterns, RequiredTraceEvents } from "../contracts/index.js";
import { isJsonRecord, readStringArray } from "../json/json-contract.js";
import { isProtectedTool, indexTools } from "./tool-registry.js";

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

  if ("agentId" in (manifestRecord ?? {}) || "mode" in (manifestRecord ?? {}) || "allowedAgents" in (manifestRecord ?? {}) || "allowedModes" in (manifestRecord ?? {})) {
    errors.push("AgentPackage must not use agentId/mode or allowedAgents/allowedModes routing");
  }

  for (const toolName of allowedTools ?? []) {
    if (isProtectedTool(toolName)) {
      errors.push(`manifest allows protected tool: ${toolName}`);
    }

    if (!toolIndex.has(toolName)) {
      errors.push(`manifest allows unknown tool: ${toolName}`);
    }
  }

  const policy = isJsonRecord(manifestRecord?.policy) ? manifestRecord.policy : undefined;
  const deniedTools = readStringArray(policy?.deniedTools);
  if (!deniedTools) {
    errors.push("manifest.policy.deniedTools must be an array");
  } else {
    for (const pattern of ProtectedToolPatterns) {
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
