import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runTraceEventSchemaDescriptor = createSdkSchemaDescriptor("RunTraceEvent", "beeloop.sdk.RunTraceEvent.v0.3");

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
    actor: { enum: ["system", "agent", "tool", "permission_guard", "model", "product"] },
    payload: { type: "object" },
    redactionLevel: { enum: ["none", "partial", "full"] }
  }
} satisfies JsonSchema;
