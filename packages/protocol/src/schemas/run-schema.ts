import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runRequestSchemaDescriptor = createSdkSchemaDescriptor("RunRequest", "waggle.sdk.RunRequest");

export const runRequestJsonSchema = {
  $id: runRequestSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "agentPackageId", "actorRef", "input"],
  properties: {
    projectId: { type: "string" },
    agentPackageId: { type: "string" },
    actorRef: { type: "string" },
    input: { type: "object" },
    contextRefs: { type: "array", items: { type: "string" } },
    requestedPermissions: { type: "array", items: { type: "object" } },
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
    external: { type: "object" },
    idempotencyKey: { type: "string" },
    callback: {
      type: "object",
      properties: {
        onEvent: { type: "string" },
        onResult: { type: "string" },
        onBusinessEffectProposal: { type: "string" }
      }
    }
  }
} satisfies JsonSchema;
