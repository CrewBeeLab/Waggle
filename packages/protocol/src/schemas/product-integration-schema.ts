import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const productIntegrationManifestSchemaDescriptor = createSdkSchemaDescriptor("ProductIntegrationManifest", "waggle.sdk.ProductIntegrationManifest");

export const productIntegrationManifestJsonSchema = {
  $id: productIntegrationManifestSchemaDescriptor.id,
  type: "object",
  required: ["productId", "displayName", "toolProvider", "callback", "contextProvider", "confirmationBridge", "dataBoundary"],
  properties: {
    productId: { type: "string" },
    displayName: { type: "string" },
    toolProvider: { type: "object" },
    callback: { type: "object" },
    contextProvider: { type: "object" },
    confirmationBridge: { type: "object" },
    dataBoundary: { type: "object" },
    providerBundle: { type: "object" }
  }
} satisfies JsonSchema;
