import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const permissionDecisionInputSchemaDescriptor = createSdkSchemaDescriptor("PermissionDecisionInput", "beeloop.sdk.PermissionDecisionInput.v0.3");
export const permissionDecisionOutputSchemaDescriptor = createSdkSchemaDescriptor("PermissionDecisionOutput", "beeloop.sdk.PermissionDecisionOutput.v0.3");

export const permissionDecisionInputJsonSchema = {
  $id: permissionDecisionInputSchemaDescriptor.id,
  type: "object",
  required: ["runId", "agentId", "mode", "packageVersion", "workspaceId", "actorUserId", "toolName", "toolInput", "resourceRefs", "capabilityToken"],
  properties: {
    runId: { type: "string" },
    agentId: { type: "string" },
    mode: { type: "string" },
    packageVersion: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    toolName: { type: "string" },
    resourceRefs: { type: "array" },
    capabilityToken: { type: "string" }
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
