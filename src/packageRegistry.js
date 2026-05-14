import { ProtectedToolPatterns, RequiredTraceEvents } from "./contracts.js";
import { isProtectedTool, indexTools } from "./toolRegistry.js";

export function getMode(manifest, modeId) {
  return manifest?.modes?.find((mode) => mode.id === modeId);
}

export function allowedToolsForMode(manifest, modeId) {
  const mode = getMode(manifest, modeId);
  return mode ? [...mode.allowedTools] : [];
}

export function validateAgentPackageManifest(manifest, toolDefinitions) {
  const errors = [];
  const toolIndex = indexTools(toolDefinitions);

  if (manifest?.kind !== "AgentPackage") {
    errors.push("manifest.kind must be AgentPackage");
  }

  if (typeof manifest?.id !== "string" || manifest.id.length === 0) {
    errors.push("manifest.id must be a non-empty string");
  }

  if (typeof manifest?.version !== "string" || manifest.version.length === 0) {
    errors.push("manifest.version must be a non-empty string");
  }

  const allowedTools = manifest?.toolManifest?.allowedTools;
  if (!Array.isArray(allowedTools) || allowedTools.length === 0) {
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

  const deniedTools = manifest?.policy?.deniedTools;
  if (!Array.isArray(deniedTools)) {
    errors.push("manifest.policy.deniedTools must be an array");
  } else {
    for (const pattern of ProtectedToolPatterns) {
      if (!deniedTools.includes(pattern)) {
        errors.push(`manifest.policy.deniedTools must include protected pattern: ${pattern}`);
      }
    }
  }

  if (manifest?.policy?.defaultDecision !== "deny") {
    errors.push("manifest.policy.defaultDecision must be deny");
  }

  if (manifest?.policy?.noSelfModification !== true) {
    errors.push("manifest.policy.noSelfModification must be true");
  }

  if (!Array.isArray(manifest?.modes) || manifest.modes.length === 0) {
    errors.push("manifest.modes must be a non-empty array");
  }

  for (const mode of manifest?.modes ?? []) {
    if (typeof mode?.id !== "string" || mode.id.length === 0) {
      errors.push("mode.id must be a non-empty string");
      continue;
    }

    if (!Array.isArray(mode.allowedTools)) {
      errors.push(`${mode.id}: allowedTools must be an array`);
      continue;
    }

    for (const toolName of mode.allowedTools) {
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

  for (const eventName of RequiredTraceEvents) {
    if (!manifest?.traceEvents?.includes(eventName)) {
      errors.push(`manifest.traceEvents must include ${eventName}`);
    }
  }

  return errors;
}
