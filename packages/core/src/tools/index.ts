import type { JsonObject, PermissionDecisionOutput } from "@crewbeelab/waggle-protocol";

export const toolProxyPipeline = [
  "PI Adapter intercepts tool call",
  "Waggle Tool Proxy receives request",
  "Permission Guard evaluates request",
  "Schema Validator validates input",
  "RunPermissionBoundary Validator checks run scope",
  "Rate Limiter checks budgets",
  "Product API or Waggle internal tool executes",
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

export const toolProxyV06ExecutionFlow = [
  "RuntimeToolExecutor receives Runtime Adapter tool call",
  "Tool Proxy validates tool execution envelope",
  "Schema Validation validates input",
  "RunPermissionBoundary Validation checks run, session, package, product, workspace, actor, environment, and expiry",
  "Permission Guard returns allow, ask, or deny",
  "Confirmation Gate creates BusinessEffectProposal or confirmation request when needed",
  "Rate Limit and Quota checks budgets",
  "Idempotency checks dedupe key for write, destructive, proposal, and callback operations",
  "Product Credential Injection happens inside Tool Proxy only",
  "Product Tool Provider, Builtin Tool, or Native Harness Tool executes deterministic logic",
  "Result Redaction produces model-visible and product-visible outputs",
  "Trace and Audit are written before product-visible completion"
] as const;

export const toolProxyV06Boundaries = {
  acceptsRuntimeDirectProductApi: false,
  acceptsAgentInstalledTools: false,
  acceptsUnregisteredTools: false,
  acceptsMissingRunPermissionBoundary: false,
  productCredentialHolder: "Tool Proxy / ProductIntegration credential manager",
  finalBusinessWriteOwner: "product_backend",
  traceFailurePolicyForHighRiskAction: "fail_closed"
} as const;

export interface ToolProxyPipelineStep {
  readonly id: string;
  readonly owner: "runtime" | "tool_proxy" | "permission_guard" | "product_backend" | "trace_audit";
  readonly failClosed: boolean;
}

export function createToolProxyPipeline(): readonly ToolProxyPipelineStep[] {
  return [
    { id: "runtime_tool_executor", owner: "runtime", failClosed: true },
    { id: "schema_validation", owner: "tool_proxy", failClosed: true },
    { id: "run_permission_boundary_validation", owner: "tool_proxy", failClosed: true },
    { id: "permission_guard", owner: "permission_guard", failClosed: true },
    { id: "confirmation_gate", owner: "product_backend", failClosed: true },
    { id: "rate_limit_quota", owner: "tool_proxy", failClosed: true },
    { id: "idempotency", owner: "tool_proxy", failClosed: true },
    { id: "credential_injection", owner: "tool_proxy", failClosed: true },
    { id: "deterministic_tool_execution", owner: "product_backend", failClosed: true },
    { id: "result_redaction", owner: "tool_proxy", failClosed: true },
    { id: "trace_audit", owner: "trace_audit", failClosed: true }
  ];
}
