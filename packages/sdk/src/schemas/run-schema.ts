import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runRequestSchemaDescriptor = createSdkSchemaDescriptor("RunRequest", "beeloop.sdk.RunRequest.v0.5");

export const runRequestJsonSchema = {
  $id: runRequestSchemaDescriptor.id,
  type: "object",
  required: ["productId", "sessionId", "workspaceId", "actorUserId", "input", "packageRef"],
  properties: {
    productId: { type: "string" },
    sessionId: { type: "string" },
    productSessionId: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    input: { type: "object" },
    context: { type: "object" },
    contextPatch: { type: "object" },
    packageRef: {
      type: "object",
      required: ["id", "version"],
      properties: {
        id: { type: "string" },
        version: { type: "string" }
      }
    },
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
