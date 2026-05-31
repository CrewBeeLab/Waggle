import type { ToolDefinition } from "@crewbeelab/waggle-protocol";
import { isJsonRecord } from "../json/json-contract.js";
import type { WaggleRepositories } from "../storage/repositories.js";
import { validateToolDefinition, validateToolRegistry } from "./tool-registry.js";

export interface ToolDefinitionValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

export interface ToolRegistryValidationResult extends ToolDefinitionValidationResult {
  readonly toolCount: number;
}

export class ToolRegistryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "toolDefinitions">) {}

  async list(): Promise<readonly ToolDefinition[]> {
    return this.repositories.toolDefinitions.list();
  }

  async get(toolName: string): Promise<ToolDefinition | undefined> {
    return this.repositories.toolDefinitions.get(toolName);
  }

  validateDefinition(toolDefinition: unknown): ToolDefinitionValidationResult {
    const errors = validateToolDefinitionForRegistry(toolDefinition);
    return { valid: errors.length === 0, errors };
  }

  validateDefinitions(toolDefinitions: unknown): ToolRegistryValidationResult {
    const baseErrors = validateToolRegistry(toolDefinitions);
    const toolCount = Array.isArray(toolDefinitions) ? toolDefinitions.length : 0;
    const policyErrors = Array.isArray(toolDefinitions) ? toolDefinitions.flatMap(validateToolDefinitionForRegistry) : [];
    const errors = [...baseErrors, ...policyErrors];
    return { valid: errors.length === 0, errors, toolCount };
  }
}

export function validateToolDefinitionForRegistry(toolDefinition: unknown): string[] {
  const errors = [...validateToolDefinition(toolDefinition)];
  const record = isJsonRecord(toolDefinition) ? toolDefinition : undefined;
  const toolName = typeof record?.name === "string" ? record.name : "<unknown>";

  if (typeof record?.description !== "string" || record.description.length === 0) {
    errors.push(`${toolName}: description must be a non-empty string`);
  }
  if (!isJsonRecord(record?.inputSchema)) {
    errors.push(`${toolName}: inputSchema must be an object schema`);
  }
  if (!isJsonRecord(record?.outputSchema)) {
    errors.push(`${toolName}: outputSchema must be an object schema`);
  }
  if (!Array.isArray(record?.resourceScopes) || !record.resourceScopes.every((scope) => typeof scope === "string" && scope.length > 0)) {
    errors.push(`${toolName}: resourceScopes must be an array of non-empty strings`);
  }
  if (typeof record?.timeoutMs !== "number" || record.timeoutMs <= 0) {
    errors.push(`${toolName}: timeoutMs must be a positive number`);
  }
  const retryPolicy = isJsonRecord(record?.retryPolicy) ? record.retryPolicy : undefined;
  if (typeof retryPolicy?.maxAttempts !== "number" || retryPolicy.maxAttempts <= 0) {
    errors.push(`${toolName}: retryPolicy.maxAttempts must be a positive number`);
  }
  if (!isKnownToolEffect(record?.effect)) {
    errors.push(`${toolName}: effect must be read, propose, draft, event, write, destructive, or system`);
  }
  if (typeof record?.directBusinessWrite !== "boolean") {
    errors.push(`${toolName}: directBusinessWrite must be boolean`);
  }
  if (record !== undefined && ("allowedAgents" in record || "allowedModes" in record)) {
    errors.push(`${toolName}: ToolDefinition must not contain allowedAgents or allowedModes`);
  }
  if (record?.toolProxyRequired !== true) {
    errors.push(`${toolName}: ToolDefinition must require Tool Proxy execution`);
  }
  if (typeof record?.productCredentialPolicy === "string" && !["tool_proxy_injected", "none"].includes(record.productCredentialPolicy)) {
    errors.push(`${toolName}: productCredentialPolicy must keep credentials in Tool Proxy or product backend`);
  }
  if (requiresIdempotency(record?.effect, record?.directBusinessWrite) && !toolDefinitionDeclaresIdempotency(record)) {
    errors.push(`${toolName}: write, destructive, system, and direct business write tools must require idempotency`);
  }
  if (requiresConfirmation(record?.riskLevel, record?.effect) && record?.confirmationRequired !== true) {
    errors.push(`${toolName}: high-risk, critical, system, write, and destructive tools must require confirmation`);
  }

  return errors;
}

function isKnownToolEffect(value: unknown): value is ToolDefinition["effect"] {
  return typeof value === "string" && ["read", "propose", "draft", "event", "write", "destructive", "system"].includes(value);
}

function requiresIdempotency(effect: unknown, directBusinessWrite: unknown): boolean {
  return directBusinessWrite === true || effect === "write" || effect === "destructive" || effect === "system";
}

function toolDefinitionDeclaresIdempotency(record: Record<string, unknown> | undefined): boolean {
  if (record?.idempotencyRequired === true) {
    return true;
  }
  const idempotency = isJsonRecord(record?.idempotency) ? record.idempotency : undefined;
  return idempotency?.required === true;
}

function requiresConfirmation(riskLevel: unknown, effect: unknown): boolean {
  return riskLevel === "high" || riskLevel === "critical" || riskLevel === "system" || effect === "write" || effect === "destructive" || effect === "system";
}
