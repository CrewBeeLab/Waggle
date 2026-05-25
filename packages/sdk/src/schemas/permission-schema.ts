import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const permissionDecisionInputSchemaDescriptor = createSdkSchemaDescriptor("PermissionDecisionInput", "beeloop.sdk.PermissionDecisionInput");
export const permissionDecisionOutputSchemaDescriptor = createSdkSchemaDescriptor("PermissionDecisionOutput", "beeloop.sdk.PermissionDecisionOutput");

export const permissionDecisionInputJsonSchema = {
  $id: permissionDecisionInputSchemaDescriptor.id,
  type: "object",
  required: ["runId", "sessionId", "packageId", "packageVersion", "workspaceId", "actorUserId", "toolName", "toolInput", "resourceRefs", "runPermissionBoundaryId"],
  properties: {
    runId: { type: "string" },
    sessionId: { type: "string" },
    packageId: { type: "string" },
    packageVersion: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    toolName: { type: "string" },
    toolInput: { type: "object" },
    resourceRefs: { type: "array" },
    runPermissionBoundaryId: { type: "string" },
    runPermissionBoundary: { type: "string" }
  }
} satisfies JsonSchema;

export const permissionDecisionOutputJsonSchema = {
  $id: permissionDecisionOutputSchemaDescriptor.id,
  type: "object",
  required: ["decision", "reason"],
  properties: {
    decision: { enum: ["allow", "ask", "deny"] },
    reason: { type: "string" },
    matchedPolicy: { type: "string" },
    requiresConfirmation: { type: "boolean" },
    confirmationTarget: { enum: ["user", "admin", "product_backend"] },
    redactions: { type: "array" }
  }
} satisfies JsonSchema;
