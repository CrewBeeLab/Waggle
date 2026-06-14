import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runRequestSchemaDescriptor = createSdkSchemaDescriptor("RunRequest", "waggle.sdk.RunRequest");
export const createSessionRunRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateSessionRunRequest", "waggle.sdk.CreateSessionRunRequest");

export const runRequestJsonSchema = {
  $id: runRequestSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "actorRef", "input"],
  properties: {
    projectId: { type: "string" },
    agentPackageId: { type: "string" },
    agentPackageVersion: { type: "string" },
    agentId: { type: "string" },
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
    modelRequest: {
      type: "object",
      properties: {
        providerId: { type: "string" },
        modelId: { type: "string" },
        smallModelId: { type: "string" },
        baseUrl: { type: "string" },
        settings: { type: "object" },
        credential: {
          oneOf: [
            { type: "object", required: ["type", "secretRef"], properties: { type: { const: "secret_ref" }, secretRef: { type: "string" } }, additionalProperties: false },
            { type: "object", required: ["type", "envKey"], properties: { type: { const: "env_ref" }, envKey: { type: "string" } }, additionalProperties: false },
            { type: "object", required: ["type", "apiKey", "persist"], properties: { type: { const: "inline_api_key" }, apiKey: { type: "string" }, persist: { const: false }, ttlSeconds: { type: "number" } }, additionalProperties: false }
          ]
        },
        reason: { type: "string" }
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

export const createSessionRunRequestJsonSchema = {
  $id: createSessionRunRequestSchemaDescriptor.id,
  type: "object",
  required: ["sessionId", "input"],
  properties: {
    sessionId: { type: "string" },
    agentId: { type: "string" },
    agentPackageId: { type: "string" },
    requestedAgentId: { type: "string" },
    requestedAgentPackageId: { type: "string" },
    input: { type: "object" },
    contextPatch: { type: "object" },
    model: runRequestJsonSchema.properties.model,
    modelRequest: runRequestJsonSchema.properties.modelRequest,
    runOptions: {
      type: "object",
      properties: {
        stream: { type: "boolean" },
        idempotencyKey: { type: "string" }
      },
      additionalProperties: false
    },
    metadata: { type: "object" }
  }
} satisfies JsonSchema;
