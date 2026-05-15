import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const agentPackageManifestSchemaDescriptor = createSdkSchemaDescriptor("AgentPackageManifest", "beeloop.sdk.AgentPackageManifest.v0.3");

export const agentPackageManifestJsonSchema = {
  $id: agentPackageManifestSchemaDescriptor.id,
  type: "object",
  required: ["kind", "id", "displayName", "version", "product", "runtime", "profile", "toolManifest", "modes", "policy", "memoryScope", "traceEvents", "evals"],
  properties: {
    kind: { const: "AgentPackage" },
    id: { type: "string" },
    displayName: { type: "string" },
    version: { type: "string" },
    product: { type: "string" },
    runtime: { type: "object" },
    profile: { type: "object" },
    toolManifest: { type: "object" },
    modes: { type: "array" },
    policy: { type: "object" },
    memoryScope: { type: "object" },
    traceEvents: { type: "array" },
    evals: { type: "array" }
  }
} satisfies JsonSchema;
