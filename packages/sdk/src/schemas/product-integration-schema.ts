import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const productIntegrationManifestSchemaDescriptor = createSdkSchemaDescriptor("ProductIntegrationManifest", "beeloop.sdk.ProductIntegrationManifest.v0.5");

export const productIntegrationManifestJsonSchema = {
  $id: productIntegrationManifestSchemaDescriptor.id,
  type: "object",
  required: ["schemaVersion", "productId", "displayName", "version", "toolProvider", "callback", "contextProvider", "confirmationBridge", "dataBoundary"],
  properties: {
    schemaVersion: { const: "beeloop.product-integration.v0.5" },
    productId: { type: "string" },
    displayName: { type: "string" },
    version: { type: "string" },
    toolProvider: { type: "object" },
    callback: { type: "object" },
    contextProvider: { type: "object" },
    confirmationBridge: { type: "object" },
    dataBoundary: { type: "object" }
  }
} satisfies JsonSchema;
