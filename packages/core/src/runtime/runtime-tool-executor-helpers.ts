import { createHash } from "node:crypto";
import type { JsonObject, JsonSchema, RuntimeToolCallInput, ToolDefinition } from "@crewbeelab/waggle-protocol";
import { isJsonRecord } from "../json/json-contract.js";

export function validateJsonSchema(value: unknown, schema: JsonSchema, path: string): readonly string[] {
  const errors: string[] = [];
  const type = schema.type;
  if (typeof type === "string" && !jsonValueMatchesType(value, type)) {
    errors.push(`${path} must be ${type}`);
    return errors;
  }
  if (type === "object" && isJsonRecord(value)) {
    const required = Array.isArray(schema.required) ? schema.required.filter((entry): entry is string => typeof entry === "string") : [];
    for (const requiredKey of required) {
      if (!(requiredKey in value)) {
        errors.push(`${path}.${requiredKey} is required`);
      }
    }
    const properties = isJsonRecord(schema.properties) ? schema.properties : {};
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (key in value && isJsonRecord(propertySchema)) {
        errors.push(...validateJsonSchema(value[key], propertySchema, `${path}.${key}`));
      }
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push(`${path} must be one of ${schema.enum.map(String).join(", ")}`);
  }
  if (typeof value === "number" && typeof schema.minimum === "number" && value < schema.minimum) {
    errors.push(`${path} must be >= ${schema.minimum}`);
  }
  if (typeof value === "number" && typeof schema.maximum === "number" && value > schema.maximum) {
    errors.push(`${path} must be <= ${schema.maximum}`);
  }
  return errors;
}

export function toolDefinitionRequiresIdempotency(toolDefinition: ToolDefinition): boolean {
  return toolDefinition.idempotencyRequired === true || toolDefinition.idempotency?.required === true || toolDefinition.effect === "write" || toolDefinition.effect === "destructive" || toolDefinition.effect === "system" || toolDefinition.directBusinessWrite === true;
}

export function readIdempotencyKey(input: JsonObject): string | undefined {
  const direct = input.idempotencyKey;
  return typeof direct === "string" && direct.length > 0 ? direct : undefined;
}

export function toolCallIdempotencyRecordId(runId: string, key: string): string {
  return `tool_call:${runId}:${key}`;
}

export function createToolIdempotencyComparableRequest(input: RuntimeToolCallInput, inputObject: JsonObject): JsonObject {
  return { runId: input.runId, sessionId: input.sessionId, packageId: input.packageId, workspaceId: input.workspaceId, actorUserId: input.actorUserId, toolName: input.toolName, input: inputObject };
}

export function createBusinessEffectProposalPayload({ input, toolCallId, timestamp, inputObject, reason }: { readonly input: RuntimeToolCallInput; readonly toolCallId: string; readonly timestamp: string; readonly inputObject: JsonObject; readonly reason: string }): JsonObject {
  return {
    id: `proposal_${stableHash({ runId: input.runId, toolCallId }).slice(7, 19)}`,
    runId: input.runId,
    productId: input.runPermissionBoundary.productId,
    workspaceId: input.workspaceId,
    kind: "business_effect_proposal",
    summary: typeof inputObject.summary === "string" ? inputObject.summary : `Confirm ${input.toolName}`,
    actions: [{ actionType: input.toolName, summary: reason, payload: redactJsonObject(inputObject) }],
    requiresConfirmation: true,
    editable: true,
    riskLevel: "medium",
    sourceRefs: [{ type: "tool_call", id: toolCallId }],
    createdAt: timestamp
  };
}

export function detailsToJsonObject(details: Readonly<Record<string, unknown>>): JsonObject {
  return Object.fromEntries(Object.entries(details));
}

export function redactJsonObject(value: JsonObject): JsonObject {
  return redactJsonValue(value) as JsonObject;
}

export function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function jsonValueMatchesType(value: unknown, type: string): boolean {
  if (type === "object") {
    return isJsonRecord(value);
  }
  if (type === "array") {
    return Array.isArray(value);
  }
  if (type === "integer") {
    return Number.isInteger(value);
  }
  if (type === "number") {
    return typeof value === "number";
  }
  if (type === "string") {
    return typeof value === "string";
  }
  if (type === "boolean") {
    return typeof value === "boolean";
  }
  if (type === "null") {
    return value === null;
  }
  return true;
}

function redactJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactJsonValue);
  }
  if (isJsonRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, isSensitiveKey(key) ? "[redacted]" : redactJsonValue(entry)]));
  }
  if (typeof value === "string") {
    return value.replace(/(token|secret|password|key)=([^\s]+)/gi, "$1=[redacted]");
  }
  return value;
}

function isSensitiveKey(key: string): boolean {
  return /token|secret|password|apiKey|credential|authorization/i.test(key);
}
