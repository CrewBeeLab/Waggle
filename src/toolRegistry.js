import { ProtectedToolPatterns, isKnownRiskLevel } from "./contracts.js";

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchToolPattern(toolName, pattern) {
  if (typeof toolName !== "string" || typeof pattern !== "string") {
    return false;
  }

  const expression = `^${pattern.split("*").map(escapeRegExp).join(".*")}$`;
  return new RegExp(expression).test(toolName);
}

export function isProtectedTool(toolName, protectedPatterns = ProtectedToolPatterns) {
  return protectedPatterns.some((pattern) => matchToolPattern(toolName, pattern));
}

export function indexTools(toolDefinitions) {
  const index = new Map();

  for (const toolDefinition of toolDefinitions) {
    if (typeof toolDefinition?.name !== "string") {
      continue;
    }

    if (index.has(toolDefinition.name)) {
      throw new Error(`Duplicate tool definition: ${toolDefinition.name}`);
    }

    index.set(toolDefinition.name, toolDefinition);
  }

  return index;
}

export function validateToolDefinition(toolDefinition) {
  const errors = [];
  const toolName = toolDefinition?.name;

  if (typeof toolName !== "string" || toolName.length === 0) {
    errors.push("tool.name must be a non-empty string");
  }

  if (typeof toolDefinition?.version !== "string" || toolDefinition.version.length === 0) {
    errors.push(`${toolName ?? "<unknown>"}: version must be a non-empty string`);
  }

  if (isProtectedTool(toolName)) {
    errors.push(`${toolName}: protected tool families cannot be registered for PlanBeeAgent`);
  }

  if (!isKnownRiskLevel(toolDefinition?.riskLevel)) {
    errors.push(`${toolName}: riskLevel must be low, medium, high, critical, or system`);
  }

  if (typeof toolDefinition?.confirmationRequired !== "boolean") {
    errors.push(`${toolName}: confirmationRequired must be boolean`);
  }

  if (!Array.isArray(toolDefinition?.allowedAgents) || toolDefinition.allowedAgents.length === 0) {
    errors.push(`${toolName}: allowedAgents must be a non-empty array`);
  }

  if (!Array.isArray(toolDefinition?.allowedModes) || toolDefinition.allowedModes.length === 0) {
    errors.push(`${toolName}: allowedModes must be a non-empty array`);
  }

  if (typeof toolDefinition?.requiredScope !== "string" || toolDefinition.requiredScope.length === 0) {
    errors.push(`${toolName}: requiredScope must be a non-empty string`);
  }

  if (typeof toolDefinition?.implementationEndpoint !== "string" || toolDefinition.implementationEndpoint.length === 0) {
    errors.push(`${toolName}: implementationEndpoint must be a non-empty string`);
  }

  if (toolDefinition?.directBusinessWrite === true && toolDefinition?.confirmationRequired !== true) {
    errors.push(`${toolName}: direct business writes must require confirmation`);
  }

  return errors;
}

export function validateToolRegistry(toolDefinitions) {
  const errors = [];
  const seen = new Set();

  if (!Array.isArray(toolDefinitions)) {
    return ["tool registry must be an array of tool definitions"];
  }

  for (const toolDefinition of toolDefinitions) {
    const toolErrors = validateToolDefinition(toolDefinition);
    errors.push(...toolErrors);

    if (seen.has(toolDefinition?.name)) {
      errors.push(`duplicate tool definition: ${toolDefinition.name}`);
    }

    if (typeof toolDefinition?.name === "string") {
      seen.add(toolDefinition.name);
    }
  }

  return errors;
}
