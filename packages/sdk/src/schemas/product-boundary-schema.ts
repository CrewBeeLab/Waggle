import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const productBoundaryManifestSchemaDescriptor = createSdkSchemaDescriptor("ProductBoundaryManifest", "beeloop.sdk.ProductBoundaryManifest.v0.4");

export const productBoundaryManifestJsonSchema = {
  $id: productBoundaryManifestSchemaDescriptor.id,
  type: "object",
  required: ["productId", "displayName", "version", "callback", "toolProvider", "businessEffects", "dataBoundary"],
  properties: {
    productId: { type: "string" },
    displayName: { type: "string" },
    version: { type: "string" },
    callback: {
      type: "object",
      required: ["url", "auth", "retryPolicy"],
      properties: {
        url: { type: "string" },
        auth: { enum: ["hmac", "mTLS", "none"] },
        retryPolicy: {
          type: "object",
          required: ["maxAttempts", "backoffMs"],
          properties: {
            maxAttempts: { type: "integer", minimum: 0 },
            backoffMs: { type: "integer", minimum: 0 }
          }
        }
      }
    },
    toolProvider: {
      type: "object",
      required: ["baseUrl", "auth", "allowedToolNamespaces"],
      properties: {
        baseUrl: { type: "string" },
        auth: { enum: ["hmac", "mTLS", "service_token"] },
        allowedToolNamespaces: { type: "array", items: { type: "string" } }
      }
    },
    businessEffects: {
      type: "object",
      required: ["owner", "directWriteByAgentAllowed", "confirmationBridgeRequiredFor"],
      properties: {
        owner: { const: "product_backend" },
        directWriteByAgentAllowed: { const: false },
        confirmationBridgeRequiredFor: { type: "array", items: { type: "string" } }
      }
    },
    dataBoundary: {
      type: "object",
      required: ["beeLoopMayStoreBusinessObjects", "beeLoopMayStoreSummaries", "beeLoopMayStoreTracePayloads"],
      properties: {
        beeLoopMayStoreBusinessObjects: { const: false },
        beeLoopMayStoreSummaries: { type: "boolean" },
        beeLoopMayStoreTracePayloads: { enum: ["none", "redacted", "summary"] }
      }
    }
  }
} satisfies JsonSchema;
