import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const capabilityTokenSchemaDescriptor = createSdkSchemaDescriptor("CapabilityToken", "beeloop.sdk.CapabilityToken.v0.5");

export const capabilityTokenJsonSchema = {
  $id: capabilityTokenSchemaDescriptor.id,
  type: "object",
  required: ["kind", "tokenId", "runId", "packageId", "productId", "workspaceId", "actorUserId", "packageVersion", "allowedTools", "deniedTools", "issuedAt", "expiresAt", "nonce"],
  properties: {
    kind: { const: "CapabilityToken" },
    tokenId: { type: "string" },
    runId: { type: "string" },
    sessionId: { type: "string" },
    packageId: { type: "string" },
    productId: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    packageVersion: { type: "string" },
    allowedTools: { type: "array", items: { type: "string" } },
    deniedTools: { type: "array", items: { type: "string" } },
    issuedAt: { type: "string" },
    expiresAt: { type: "string" },
    nonce: { type: "string" }
  }
} satisfies JsonSchema;
