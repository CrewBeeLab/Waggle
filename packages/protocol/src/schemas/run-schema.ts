import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runRequestSchemaDescriptor = createSdkSchemaDescriptor("RunRequest", "waggle.sdk.RunRequest");

export const runRequestJsonSchema = {
  $id: runRequestSchemaDescriptor.id,
  type: "object",
  required: ["productId", "sessionId", "workspaceId", "actorUserId", "input"],
  properties: {
    productId: { type: "string" },
    sessionId: { type: "string" },
    productSessionId: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    input: { type: "object" },
    context: { type: "object" },
    contextPatch: { type: "object" },
    callbackUrl: { type: "string" },
    idempotencyKey: { type: "string" },
    callback: {
      type: "object",
      required: ["url", "auth"],
      properties: {
        url: { type: "string" },
        auth: { enum: ["hmac", "none"] }
      }
    }
  }
} satisfies JsonSchema;
