import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const agentPackageManifestSchemaDescriptor = createSdkSchemaDescriptor("AgentPackageManifest", "waggle.sdk.AgentPackageManifest");

export const agentPackageManifestJsonSchema = {
  $id: agentPackageManifestSchemaDescriptor.id,
  type: "object",
  required: ["kind", "packageId", "id", "displayName", "version", "productId", "runtime", "profile", "toolManifest", "policy", "memoryScope", "traceEvents", "evals"],
  properties: {
    kind: { const: "AgentPackage" },
    packageId: { type: "string" },
    id: { type: "string" },
    displayName: { type: "string" },
    version: { type: "string" },
    productId: { type: "string" },
    productIntegrationId: { type: "string" },
    packageKind: { enum: ["agent", "team", "flow"] },
    runtime: { type: "object" },
    profile: { type: "object" },
    toolManifest: { type: "object" },
    model: { type: "object" },
    tools: { type: "array" },
    policy: { type: "object" },
    memoryScope: { type: "object" },
    session: { type: "object" },
    environment: { type: "object" },
    outputContract: { type: "object" },
    traceEvents: { type: "array" },
    evals: { type: "array" }
  }
} satisfies JsonSchema;
