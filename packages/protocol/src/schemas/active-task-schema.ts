import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const activeTaskItemSchemaDescriptor = createSdkSchemaDescriptor("ActiveTaskItem", "waggle.sdk.ActiveTaskItem");
export const activeTaskSnapshotResponseSchemaDescriptor = createSdkSchemaDescriptor("ActiveTaskSnapshotResponse", "waggle.sdk.ActiveTaskSnapshotResponse");

export const activeTaskItemJsonSchema = {
  $id: activeTaskItemSchemaDescriptor.id,
  type: "object",
  additionalProperties: false,
  required: ["projectId", "sessionId", "runId", "status", "updatedAt", "requiresAction", "eventSequence"],
  properties: {
    projectId: { type: "string" },
    sessionId: { type: "string" },
    runId: { type: "string" },
    status: { enum: ["queued", "starting", "running", "waiting_confirmation"] },
    updatedAt: { type: "string", format: "date-time" },
    requiresAction: { type: "boolean" },
    eventSequence: { type: "integer", minimum: 0 }
  }
} satisfies JsonSchema;

export const activeTaskSnapshotResponseJsonSchema = {
  $id: activeTaskSnapshotResponseSchemaDescriptor.id,
  type: "object",
  additionalProperties: false,
  required: ["items", "snapshotAt", "hasMore"],
  properties: {
    items: { type: "array", items: { $ref: activeTaskItemJsonSchema.$id } },
    snapshotAt: { type: "string", format: "date-time" },
    nextCursor: { type: "string" },
    hasMore: { type: "boolean" }
  }
} satisfies JsonSchema;
