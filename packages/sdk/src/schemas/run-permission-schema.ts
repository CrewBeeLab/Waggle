import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const runPermissionSnapshotSchemaDescriptor = createSdkSchemaDescriptor("RunPermissionSnapshot", "beeloop.sdk.RunPermissionSnapshot.v0.5");

export const runPermissionSnapshotJsonSchema = {
  $id: runPermissionSnapshotSchemaDescriptor.id,
  type: "object",
  required: ["runId", "sessionId", "packageRef", "productId", "workspaceId", "actorUserId", "environmentRef", "allowedTools", "deniedTools", "askTools", "confirmationRules", "sandboxRules", "policyHash", "createdAt"],
  properties: {
    runId: { type: "string" },
    sessionId: { type: "string" },
    packageRef: { type: "object", required: ["id", "version"], properties: { id: { type: "string" }, version: { type: "string" } } },
    productId: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    environmentRef: { type: "string" },
    allowedTools: { type: "array", items: { type: "string" } },
    deniedTools: { type: "array", items: { type: "string" } },
    askTools: { type: "array", items: { type: "string" } },
    confirmationRules: { type: "array" },
    sandboxRules: { type: "array" },
    policyHash: { type: "string" },
    createdAt: { type: "string" },
    expiresAt: { type: "string" }
  }
} satisfies JsonSchema;
