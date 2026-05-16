import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const memoryRecordSchemaDescriptor = createSdkSchemaDescriptor("MemoryRecord", "beeloop.sdk.MemoryRecord.v0.3");

export const memoryRecordJsonSchema = {
  $id: memoryRecordSchemaDescriptor.id,
  type: "object",
  required: ["id", "scope", "content", "sourceType", "confidence", "sensitivity", "createdAt", "updatedAt", "accessPolicy"],
  properties: {
    id: { type: "string" },
    scope: { enum: ["run", "session", "user", "workspace", "agent", "package"] },
    content: { type: "string" },
    sourceType: { enum: ["chat_summary", "user_confirmed", "tool_result", "manual"] },
    confidence: { type: "number" },
    sensitivity: { enum: ["normal", "sensitive", "secret"] },
    embeddingId: { type: "string" },
    embedding: { type: "array", items: { type: "number" } },
    createdAt: { type: "string" },
    updatedAt: { type: "string" },
    expiresAt: { type: "string" },
    deletedAt: { type: "string" },
    accessPolicy: { type: "object" }
  }
} satisfies JsonSchema;
