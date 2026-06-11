import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runPermissionBoundarySchemaDescriptor = createSdkSchemaDescriptor("RunPermissionBoundary", "waggle.sdk.RunPermissionBoundary");

export const runPermissionBoundaryJsonSchema = {
  $id: runPermissionBoundarySchemaDescriptor.id,
  type: "object",
  required: ["kind", "boundaryId", "runId", "sessionId", "packageId", "productId", "workspaceId", "actorUserId", "packageVersion", "environmentRef", "allowedTools", "deniedTools", "askTools", "confirmationRules", "sandboxRules", "auditRequired", "policyHash", "compiledAt", "expiresAt"],
  properties: {
    kind: { const: "RunPermissionBoundary" },
    boundaryId: { type: "string" },
    runId: { type: "string" },
    sessionId: { type: "string" },
    packageId: { type: "string" },
    productId: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    packageVersion: { type: "string" },
    environmentRef: { type: "string" },
    allowedTools: { type: "array", items: { type: "string" } },
    deniedTools: { type: "array", items: { type: "string" } },
    askTools: { type: "array", items: { type: "string" } },
    confirmationRules: { type: "array" },
    providerRules: { type: "object" },
    modelRules: { type: "object" },
    sandboxRules: { type: "array" },
    auditRequired: { type: "boolean" },
    policyHash: { type: "string" },
    compiledAt: { type: "string" },
    expiresAt: { type: "string" },
    issuer: { type: "string" },
    audience: { type: "string" },
    signature: { type: "string" }
  }
} satisfies JsonSchema;
