import type { ToolDefinition } from "@crewbeelab/beeloop-sdk";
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

  if (manifestRecord?.schemaVersion !== "beeloop.agent-package.v0.5") {
    errors.push("manifest.schemaVersion must be beeloop.agent-package.v0.5");
  }

  if (typeof manifestRecord?.packageId !== "string" || manifestRecord.packageId.length === 0) {
    errors.push("manifest.packageId must be a non-empty string");
  }

  if (typeof manifestRecord?.id !== "string" || manifestRecord.id.length === 0) {
    errors.push("manifest.id must be a non-empty string");
  }

  if (typeof manifestRecord?.packageId === "string" && typeof manifestRecord?.id === "string" && manifestRecord.packageId !== manifestRecord.id) {
    errors.push("manifest.packageId must match manifest.id compatibility alias");
  }

  if (typeof manifestRecord?.version !== "string" || manifestRecord.version.length === 0) {
    errors.push("manifest.version must be a non-empty string");
  }

  const toolManifest = isJsonRecord(manifestRecord?.toolManifest) ? manifestRecord.toolManifest : undefined;
  const allowedTools = readStringArray(toolManifest?.allowedTools);
  if (!allowedTools || allowedTools.length === 0) {
    errors.push("manifest.toolManifest.allowedTools must be a non-empty array");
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
