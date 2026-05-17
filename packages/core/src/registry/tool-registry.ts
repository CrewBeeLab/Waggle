import type { ToolDefinition } from "@crewbeelab/beeloop-sdk";
import { ProtectedToolPatterns, isKnownRiskLevel } from "../contracts/index.js";
import { isJsonRecord, readStringArray } from "../json/json-contract.js";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchToolPattern(toolName: unknown, pattern: unknown): boolean {
  if (typeof toolName !== "string" || typeof pattern !== "string") {
    return false;
  }

  const expression = `^${pattern.split("*").map(escapeRegExp).join(".*")}$`;
  return new RegExp(expression).test(toolName);
}

export function isProtectedTool(toolName: unknown, protectedPatterns: readonly string[] = ProtectedToolPatterns): boolean {
  return protectedPatterns.some((pattern) => matchToolPattern(toolName, pattern));
}

export function indexTools(toolDefinitions: readonly ToolDefinition[]): Map<string, ToolDefinition> {
  const index = new Map<string, ToolDefinition>();

  for (const toolDefinition of toolDefinitions) {
    if (typeof toolDefinition.name !== "string") {
      continue;
    }

    if (index.has(toolDefinition.name)) {
      throw new Error(`Duplicate tool definition: ${toolDefinition.name}`);
    }

    index.set(toolDefinition.name, toolDefinition);
  }

  return index;
}

export function validateToolDefinition(toolDefinition: unknown): string[] {
  const errors: string[] = [];
  const record = isJsonRecord(toolDefinition) ? toolDefinition : undefined;
  const toolName = record?.name;
  const toolNameForMessage = typeof toolName === "string" ? toolName : "<unknown>";

  if (typeof toolName !== "string" || toolName.length === 0) {
    errors.push("tool.name must be a non-empty string");
  }

  if (typeof record?.version !== "string" || record.version.length === 0) {
    errors.push(`${toolNameForMessage}: version must be a non-empty string`);
  }

  if (isProtectedTool(toolName)) {
    errors.push(`${toolNameForMessage}: protected tool families cannot be registered for Agent Packages`);
  }

  if (!isKnownRiskLevel(record?.riskLevel)) {
    errors.push(`${toolNameForMessage}: riskLevel must be low, medium, high, critical, or system`);
  }

  if (typeof record?.confirmationRequired !== "boolean") {
    errors.push(`${toolNameForMessage}: confirmationRequired must be boolean`);
  }

  const allowedAgents = readStringArray(record?.allowedAgents);
  if (!allowedAgents || allowedAgents.length === 0) {
    errors.push(`${toolNameForMessage}: allowedAgents must be a non-empty array`);
  }

  const allowedModes = readStringArray(record?.allowedModes);
  if (!allowedModes || allowedModes.length === 0) {
    errors.push(`${toolNameForMessage}: allowedModes must be a non-empty array`);
  }

  if (typeof record?.requiredScope !== "string" || record.requiredScope.length === 0) {
    errors.push(`${toolNameForMessage}: requiredScope must be a non-empty string`);
  }

  if (typeof record?.implementationEndpoint !== "string" || record.implementationEndpoint.length === 0) {
    errors.push(`${toolNameForMessage}: implementationEndpoint must be a non-empty string`);
  }

  if (record?.directBusinessWrite === true && record.confirmationRequired !== true) {
    errors.push(`${toolNameForMessage}: direct business writes must require confirmation`);
  }

  return errors;
}

export function validateToolRegistry(toolDefinitions: unknown): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();

  if (!Array.isArray(toolDefinitions)) {
    return ["tool registry must be an array of tool definitions"];
  }

  for (const toolDefinition of toolDefinitions) {
    const record = isJsonRecord(toolDefinition) ? toolDefinition : undefined;
    const toolName = record?.name;
    errors.push(...validateToolDefinition(toolDefinition));

    if (typeof toolName === "string") {
      if (seen.has(toolName)) {
        errors.push(`duplicate tool definition: ${toolName}`);
      }
      seen.add(toolName);
    }
  }

  return errors;
}
