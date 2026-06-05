import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const agentSessionRecordSchemaDescriptor = createSdkSchemaDescriptor("AgentSessionRecord", "waggle.sdk.AgentSessionRecord");
export const agentRunRecordSchemaDescriptor = createSdkSchemaDescriptor("AgentRunRecord", "waggle.sdk.AgentRunRecord");

export const agentSessionRecordJsonSchema = {
  $id: agentSessionRecordSchemaDescriptor.id,
  type: "object",
  required: ["id", "projectId", "actorUserId", "packageRef", "status", "environmentId", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string" },
    projectId: { type: "string" },
    productId: { type: "string" },
    productSessionId: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    packageRef: { type: "object", required: ["id", "version"], properties: { id: { type: "string" }, version: { type: "string" } } },
    status: { enum: ["active", "idle", "closed", "archived"] },
    environmentId: { type: "string" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  }
} satisfies JsonSchema;

export const agentRunRecordJsonSchema = {
  $id: agentRunRecordSchemaDescriptor.id,
  type: "object",
  required: ["id", "sessionId", "projectId", "actorUserId", "packageRef", "status", "inputRef", "createdAt"],
  properties: {
    id: { type: "string" },
    sessionId: { type: "string" },
    projectId: { type: "string" },
    productId: { type: "string" },
    actorUserId: { type: "string" },
    packageRef: { type: "object", required: ["id", "version"], properties: { id: { type: "string" }, version: { type: "string" } }, additionalProperties: false },
    status: { enum: ["created", "project_resolved", "workspace_resolved", "session_resolved", "package_loaded", "permission_boundary_compiled", "workspace_view_created", "context_packed", "worker_scheduled", "running", "waiting_for_tool", "waiting_for_confirmation", "succeeded", "failed", "cancelled", "expired"] },
    inputRef: { type: "string" },
    model: { type: "object" },
    runPermissionBoundaryId: { type: "string" },
    workerId: { type: "string" },
    environmentId: { type: "string" },
    idempotencyKey: { type: "string" },
    createdAt: { type: "string" },
    startedAt: { type: "string" },
    completedAt: { type: "string" },
    updatedAt: { type: "string" },
    failure: { type: "object" },
    resultSummary: { type: "object" },
    metadata: { type: "object" }
  },
  additionalProperties: false
} satisfies JsonSchema;
