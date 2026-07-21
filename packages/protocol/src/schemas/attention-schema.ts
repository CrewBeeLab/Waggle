import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const taskAttentionItemSchemaDescriptor = createSdkSchemaDescriptor("TaskAttentionItem", "waggle.sdk.TaskAttentionItem");
export const taskAttentionFeedResponseSchemaDescriptor = createSdkSchemaDescriptor("TaskAttentionFeedResponse", "waggle.sdk.TaskAttentionFeedResponse");

export const taskAttentionItemJsonSchema = {
  $id: taskAttentionItemSchemaDescriptor.id,
  type: "object",
  additionalProperties: false,
  required: ["id", "cursor", "projectId", "sessionId", "runId", "kind", "occurredAt", "requiresAction", "title", "status"],
  properties: {
    id: { type: "string" },
    cursor: { type: "string" },
    projectId: { type: "string" },
    sessionId: { type: "string" },
    runId: { type: "string" },
    kind: { enum: ["approval_required", "completed", "failed", "cancelled", "expired"] },
    occurredAt: { type: "string", format: "date-time" },
    requiresAction: { type: "boolean" },
    title: { type: "string", maxLength: 80 },
    status: { enum: ["pending", "resolved", "succeeded", "failed", "cancelled", "expired"] }
  }
} satisfies JsonSchema;

export const taskAttentionFeedResponseJsonSchema = {
  $id: taskAttentionFeedResponseSchemaDescriptor.id,
  type: "object",
  additionalProperties: false,
  required: ["items", "hasMore", "retention"],
  properties: {
    items: { type: "array", items: { $ref: taskAttentionItemJsonSchema.$id } },
    nextCursor: { type: "string" },
    hasMore: { type: "boolean" },
    retention: {
      type: "object",
      additionalProperties: false,
      required: ["mode"],
      properties: {
        mode: { const: "source_event_history" },
        earliestCursor: { type: "string" },
        latestCursor: { type: "string" }
      }
    }
  }
} satisfies JsonSchema;
