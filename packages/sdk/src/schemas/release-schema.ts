import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const releaseRequestSchemaDescriptor = createSdkSchemaDescriptor("ReleaseRequest", "beeloop.sdk.ReleaseRequest.v0.3");

export const releaseRequestJsonSchema = {
  $id: releaseRequestSchemaDescriptor.id,
  type: "object",
  required: ["packageId", "version", "evidence", "approvedBy"],
  properties: {
    packageId: { type: "string" },
    version: { type: "string" },
    evidence: { type: "object" },
    approvedBy: { type: "string" }
  }
} satisfies JsonSchema;
