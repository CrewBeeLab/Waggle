import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const agentSessionRecordSchemaDescriptor = createSdkSchemaDescriptor("AgentSessionRecord", "waggle.sdk.AgentSessionRecord");
export const publicProjectSessionViewSchemaDescriptor = createSdkSchemaDescriptor("PublicProjectSessionView", "waggle.sdk.PublicProjectSessionView");
export const projectSessionsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectSessionsResponse", "waggle.sdk.ProjectSessionsResponse");
export const agentRunRecordSchemaDescriptor = createSdkSchemaDescriptor("AgentRunRecord", "waggle.sdk.AgentRunRecord");

const packageRefJsonSchema = { type: "object", required: ["id", "version"], properties: { id: { type: "string" }, version: { type: "string" } }, additionalProperties: false } as const;
const publicProjectSessionLatestRunSummaryJsonSchema = {
  type: "object",
  required: ["status", "updatedAt", "pendingConfirmationCount"],
  properties: {
    runId: { type: "string" },
    status: { enum: ["idle", "running", "waiting_for_approval", "succeeded", "failed", "cancelled", "expired"] },
    updatedAt: { type: "string" },
    pendingConfirmationCount: { type: "integer", minimum: 0 }
  },
  additionalProperties: false
} as const;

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
    packageRef: packageRefJsonSchema,
    status: { enum: ["active", "idle", "archived"] },
    environmentId: { type: "string" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" },
    archivedAt: { type: "string" }
  }
} satisfies JsonSchema;

export const publicProjectSessionViewJsonSchema = {
  $id: publicProjectSessionViewSchemaDescriptor.id,
  type: "object",
  required: ["sessionId", "id", "actorUserId", "packageRef", "status", "environmentId", "createdAt", "updatedAt"],
  properties: {
    sessionId: { type: "string" },
    id: { type: "string" },
    projectId: { type: "string" },
    actorUserId: { type: "string" },
    packageRef: packageRefJsonSchema,
    status: { enum: ["active", "idle", "archived"] },
    environmentId: { type: "string" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" },
    archivedAt: { type: "string" },
    latestRunSummary: publicProjectSessionLatestRunSummaryJsonSchema,
    metadata: { type: "object" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectSessionsResponseJsonSchema = {
  $id: projectSessionsResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "sessions"],
  properties: {
    projectId: { type: "string" },
    sessions: { type: "array", items: { $ref: publicProjectSessionViewSchemaDescriptor.id } }
  },
  additionalProperties: false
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
    packageRef: packageRefJsonSchema,
    requestedAgentPackageId: { type: "string" },
    requestedAgentId: { type: "string" },
    resolvedAgentPackageSource: { enum: ["request", "session_binding", "project_default", "template_expanded_default", "deployment_default", "waggle_builtin_default"] },
    resolvedAgentId: { type: "string" },
    resolvedAgentSource: { enum: ["request", "session_default", "project_default", "package_default", "single_runnable_agent"] },
    status: { enum: ["created", "project_resolved", "workspace_resolved", "session_resolved", "package_loaded", "permission_boundary_compiled", "workspace_view_created", "context_packed", "worker_scheduled", "running", "waiting_for_tool", "waiting_for_confirmation", "succeeded", "failed", "cancelled", "expired"] },
    inputRef: { type: "string" },
    model: { type: "object" },
    runModelSurfaceId: { type: "string" },
    runPermissionBoundaryId: { type: "string" },
    workerId: { type: "string" },
    environmentId: { type: "string" },
    idempotencyKey: { type: "string" },
    createdAt: { type: "string" },
    startedAt: { type: "string" },
    completedAt: { type: "string" },
    updatedAt: { type: "string" },
    failure: {
      type: "object",
      required: ["code", "category", "reason", "retryable"],
      properties: {
        code: { type: "string" },
        category: { enum: ["connection", "authentication", "rate_limit", "quota", "timeout", "output_limit", "invalid_response", "adapter", "runtime", "cancelled", "expired"] },
        reason: { type: "string" },
        retryable: { type: "boolean" },
        upstreamStatus: { type: "integer", minimum: 100, maximum: 599 },
        providerCode: { type: "string" }
      },
      additionalProperties: false
    },
    resultSummary: { type: "object" },
    metadata: { type: "object" }
  },
  additionalProperties: false
} satisfies JsonSchema;
