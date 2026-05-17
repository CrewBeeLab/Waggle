import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const agentPackageManifestSchemaDescriptor = createSdkSchemaDescriptor("AgentPackageManifest", "beeloop.sdk.AgentPackageManifest.v0.5");

export const agentPackageManifestJsonSchema = {
  $id: agentPackageManifestSchemaDescriptor.id,
  type: "object",
  required: ["schemaVersion", "kind", "packageId", "id", "displayName", "version", "productId", "runtime", "profile", "toolManifest", "policy", "memoryScope", "traceEvents", "evals"],
  properties: {
    schemaVersion: { const: "beeloop.agent-package.v0.5" },
    kind: { const: "AgentPackage" },
    packageId: { type: "string" },
    id: { type: "string" },
    displayName: { type: "string" },
    version: { type: "string" },
    productId: { type: "string" },
    productIntegrationId: { type: "string" },
    packageKind: { enum: ["agent", "team", "flow_entry"] },
    runtime: { type: "object" },
    profile: { type: "object" },
    toolManifest: { type: "object" },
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
