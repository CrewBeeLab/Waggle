import type { JsonObject, PermissionDecisionOutput } from "@crewbeelab/beeloop-sdk";

export const toolProxyPipeline = [
  "PI Adapter intercepts tool call",
  "BeeLoop Tool Proxy receives request",
  "Permission Guard evaluates request",
  "Schema Validator validates input",
  "RunPermissionBoundary Validator checks run scope",
  "Rate Limiter checks budgets",
  "Product API or BeeLoop internal tool executes",
  "Result Redactor filters output",
  "Trace and Audit records are written",
  "Result returns to Agent"
] as const;

export const permanentlyDeniedTools = [
  "shell.exec",
  "fs.read",
  "fs.write",
  "http.fetch_any",
  "database.query",
  "redis.query",
  "object_store.raw",
  "kubernetes.api",
  "docker.sock",
  "agent_package.update",
  "permission_policy.update",
  "model_provider.update",
  "settings.update"
] as const;

export interface ToolCallRequest {
  readonly runId: string;
  readonly toolCallId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly toolName: string;
  readonly idempotencyKey: string;
  readonly runPermissionBoundaryId: string;
  readonly runPermissionBoundary: string;
  readonly input: unknown;
}

export interface ToolCallResult {
  readonly toolCallId: string;
  readonly status: "ok" | "ask" | "denied" | "conflict" | "timeout" | "error";
  readonly output?: unknown;
  readonly permissionDecision?: PermissionDecisionOutput;
  readonly auditRef: string;
  readonly traceEventId: string;
  readonly redactedDetails?: JsonObject;
}

export interface ToolProxy {
  callTool(input: ToolCallRequest): Promise<ToolCallResult>;
}

export const toolProxyContractPlan = {
  entrypoint: "ToolProxy.callTool",
  onlyExecutionPath: true,
  runtimeAdapterDirectProductApiAccess: false,
  enforcesSchemaValidation: true,
  enforcesRunPermissionBoundaryValidation: true,
  runPermissionBoundaryIsRequiredExecutionBoundary: true,
  enforcesPermissionGuard: true,
  enforcesRateLimitAndIdempotency: true,
  writesTraceAndAudit: true,
  implementationStatus: "contract_skeleton"
} as const;
