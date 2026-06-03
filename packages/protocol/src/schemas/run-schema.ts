import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runRequestSchemaDescriptor = createSdkSchemaDescriptor("RunRequest", "waggle.sdk.RunRequest");

export const runRequestJsonSchema = {
  $id: runRequestSchemaDescriptor.id,
  type: "object",
  required: ["productId", "sessionId", "workspaceId", "actorUserId", "input"],
  properties: {
    productId: { type: "string" },
    projectId: { type: "string" },
    project: { type: "object" },
    sessionId: { type: "string" },
    productSessionId: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    agentPackageId: { type: "string" },
    input: { type: "object" },
    context: { type: "object" },
    contextPatch: { type: "object" },
    model: {
      type: "object",
      required: ["providerId", "model"],
      properties: {
        providerId: { type: "string" },
        model: { type: "string" },
        baseUrl: { type: "string" },
        thinkingLevel: { enum: ["off", "minimal", "low", "medium", "high", "xhigh"] },
        credentialRef: {
          type: "object",
          required: ["kind", "ref"],
          properties: {
            kind: { enum: ["env", "secret_store", "product_integration"] },
            ref: { type: "string" },
            productId: { type: "string" }
          },
          additionalProperties: false
        }
      },
      additionalProperties: false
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
