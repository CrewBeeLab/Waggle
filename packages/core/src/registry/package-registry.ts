import type { AgentModeDefinition, ToolDefinition } from "@crewbeelab/beeloop-sdk";
import { ProtectedToolPatterns, RequiredTraceEvents } from "../contracts/index.js";
import { isJsonRecord, readStringArray } from "../json/json-contract.js";
import { isProtectedTool, indexTools } from "./tool-registry.js";

function readManifestModes(manifest: unknown): unknown[] {
  if (!isJsonRecord(manifest) || !Array.isArray(manifest.modes)) {
    return [];
  }

  return manifest.modes;
}

function isAgentModeDefinition(value: unknown): value is AgentModeDefinition {
  if (!isJsonRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.description === "string" &&
    readStringArray(value.allowedTools) !== undefined &&
    typeof value.allowBusinessWrites === "boolean" &&
    typeof value.confirmationBoundary === "string" &&
    readStringArray(value.uiCards) !== undefined
  );
}

export function getMode(manifest: unknown, modeId: string): AgentModeDefinition | undefined {
  return readManifestModes(manifest).find((mode): mode is AgentModeDefinition => isAgentModeDefinition(mode) && mode.id === modeId);
}

export function allowedToolsForMode(manifest: unknown, modeId: string): string[] {
  const mode = getMode(manifest, modeId);
  return mode ? [...mode.allowedTools] : [];
}

export function validateAgentPackageManifest(manifest: unknown, toolDefinitions: readonly ToolDefinition[]): string[] {
  const errors: string[] = [];
  const toolIndex = indexTools(toolDefinitions);
  const manifestRecord = isJsonRecord(manifest) ? manifest : undefined;

  if (manifestRecord?.kind !== "AgentPackage") {
    errors.push("manifest.kind must be AgentPackage");
  }

  if (typeof manifestRecord?.id !== "string" || manifestRecord.id.length === 0) {
    errors.push("manifest.id must be a non-empty string");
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

  const modes = readManifestModes(manifest);
  if (modes.length === 0) {
    errors.push("manifest.modes must be a non-empty array");
  }

  for (const mode of modes) {
    if (!isJsonRecord(mode)) {
      errors.push("mode must be an object");
      continue;
    }

    if (typeof mode.id !== "string" || mode.id.length === 0) {
      errors.push("mode.id must be a non-empty string");
      continue;
    }

    const modeAllowedTools = readStringArray(mode.allowedTools);
    if (!modeAllowedTools) {
      errors.push(`${mode.id}: allowedTools must be an array`);
      continue;
    }

    for (const toolName of modeAllowedTools) {
      if (!allowedTools?.includes(toolName)) {
        errors.push(`${mode.id}: tool is not listed in package allowedTools: ${toolName}`);
      }

      const toolDefinition = toolIndex.get(toolName);
      if (!toolDefinition) {
        errors.push(`${mode.id}: unknown tool: ${toolName}`);
        continue;
      }

      if (!toolDefinition.allowedModes.includes(mode.id)) {
        errors.push(`${mode.id}: tool definition does not allow this mode: ${toolName}`);
      }

      if (mode.allowBusinessWrites === false && toolDefinition.directBusinessWrite === true) {
        errors.push(`${mode.id}: direct business write tool is forbidden: ${toolName}`);
      }
    }
  }

  const councilMode = getMode(manifest, "decision_council");
  for (const toolName of councilMode?.allowedTools ?? []) {
    if (toolName.startsWith("todos.") || toolName.startsWith("action_plans.")) {
      errors.push(`decision_council must not expose Todo or ActionPlan tool: ${toolName}`);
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
