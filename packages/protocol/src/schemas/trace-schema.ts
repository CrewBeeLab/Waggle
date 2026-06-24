import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runEventSchemaDescriptor = createSdkSchemaDescriptor("RunEvent", "waggle.sdk.RunEvent");
export const runTraceEventSchemaDescriptor = createSdkSchemaDescriptor("RunTraceEvent", "waggle.sdk.RunTraceEvent");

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
