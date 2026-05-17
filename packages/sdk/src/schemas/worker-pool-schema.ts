import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runnerWorkerPoolManifestSchemaDescriptor = createSdkSchemaDescriptor("RunnerWorkerPoolManifest", "beeloop.sdk.RunnerWorkerPoolManifest.v0.5");

export const runnerWorkerPoolManifestJsonSchema = {
  $id: runnerWorkerPoolManifestSchemaDescriptor.id,
  type: "object",
  required: ["poolId", "workerProfile", "runtimeAdapters", "isolationProfiles", "maxConcurrentRuns", "sessionAffinity", "environmentAffinity", "resourceClass"],
  properties: {
    poolId: { type: "string" },
    workerProfile: { enum: ["product_api", "coding_workspace", "native_harness", "sandbox_job"] },
    runtimeAdapters: { type: "array", items: { type: "string" } },
    isolationProfiles: { type: "array", items: { type: "string" } },
    maxConcurrentRuns: { type: "integer" },
    sessionAffinity: { enum: ["none", "soft", "required"] },
    environmentAffinity: { enum: ["none", "workspace", "native_session"] },
    resourceClass: { enum: ["small", "medium", "large", "gpu"] }
  }
} satisfies JsonSchema;
