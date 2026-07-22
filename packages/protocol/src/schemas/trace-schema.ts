import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runEventSchemaDescriptor = createSdkSchemaDescriptor("RunEvent", "waggle.sdk.RunEvent");
export const runTraceEventSchemaDescriptor = createSdkSchemaDescriptor("RunTraceEvent", "waggle.sdk.RunTraceEvent");
export const runProgressPayloadSchemaDescriptor = createSdkSchemaDescriptor("RunProgressPayload", "waggle.sdk.RunProgressPayload");
export const toolFailureSchemaDescriptor = createSdkSchemaDescriptor("ToolFailure", "waggle.sdk.ToolFailure");

export const runProgressPayloadJsonSchema = {
  $id: runProgressPayloadSchemaDescriptor.id,
  type: "object",
  additionalProperties: false,
  required: ["phase", "lastProgressAt"],
  properties: {
    phase: { enum: ["preparing", "model", "tool", "waiting_for_confirmation", "finalizing"] },
    lastProgressAt: { type: "string", format: "date-time" }
  }
} satisfies JsonSchema;

export const toolFailureJsonSchema = {
  $id: toolFailureSchemaDescriptor.id,
  type: "object",
  additionalProperties: false,
  required: ["category", "code", "reason", "recoveryAction", "retryable"],
  properties: {
    category: { enum: ["schema_input", "patch_parse", "path_guard", "policy", "workspace_view", "provider", "internal"] },
    code: { type: "string", pattern: "^[A-Za-z0-9_.-]{1,64}$" },
    reason: { type: "string", maxLength: 256 },
    recoveryAction: { enum: ["revise_input", "request_permission", "inspect_workspace", "retry", "contact_operator", "stop"] },
    retryable: { type: "boolean" },
    inputFingerprint: { type: "string", maxLength: 128 }
  }
} satisfies JsonSchema;

export const runEventJsonSchema = {
  $id: runEventSchemaDescriptor.id,
  type: "object",
  required: ["id", "runId", "sessionId", "sequence", "type", "timestamp", "payload", "visibility"],
  properties: {
    id: { type: "string" },
    eventId: { type: "string" },
    runId: { type: "string" },
    sessionId: { type: "string" },
    projectId: { type: "string" },
    sequence: { type: "integer", minimum: 0 },
    type: { type: "string" },
    timestamp: { type: "string", format: "date-time" },
    payload: { type: "object" },
    source: { enum: ["control_plane", "runtime", "model", "tool_proxy", "workspace_guard", "provider", "user", "system"] },
    visibility: { enum: ["user", "developer", "audit", "product", "dev_console", "internal"] },
    redactionLevel: { enum: ["none", "partial", "full"] },
    correlation: { type: "object" },
    schemaVersion: { type: "string" }
  }
} satisfies JsonSchema;

export const runTraceEventJsonSchema = {
  $id: runTraceEventSchemaDescriptor.id,
  type: "object",
  required: ["id", "runId", "type", "sequence", "timestamp", "actor", "payload", "redactionLevel"],
  properties: {
    id: { type: "string" },
    runId: { type: "string" },
    type: { type: "string" },
    sequence: { type: "integer" },
    timestamp: { type: "string" },
    actor: { enum: ["system", "runtime", "agent", "tool", "permission_guard", "model", "product"] },
    payload: { type: "object" },
    redactionLevel: { enum: ["none", "partial", "full"] }
  }
} satisfies JsonSchema;
