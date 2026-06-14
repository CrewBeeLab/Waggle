import type { PermissionDecision as SdkPermissionDecision, RiskLevel as SdkRiskLevel } from "@crewbeelab/waggle-protocol";

export const PermissionDecision = Object.freeze({
  ALLOW: "allow",
  ASK: "ask",
  DENY: "deny"
} satisfies Record<string, SdkPermissionDecision>);

export type PermissionDecisionValue = SdkPermissionDecision;

export const RiskLevel = Object.freeze({
  LOW: "low",
  MEDIUM: "medium",
  HIGH: "high",
  CRITICAL: "critical",
  SYSTEM: "system"
} satisfies Record<string, SdkRiskLevel>);

export type RiskLevelValue = SdkRiskLevel;

export const ProtectedToolPatterns = Object.freeze([
  "fs.*",
  "shell.*",
  "database.*",
  "network.*",
  "http.fetch_any",
  "redis.*",
  "object_store.*",
  "kubernetes.*",
  "docker.*",
  "agent_package.*",
  "permission_policy.*",
  "tool_registry.*",
  "model_gateway.keys.*",
  "model_provider.*",
  "sandbox.escape",
  "settings.update"
] as const);

export const RequiredTraceEvents = Object.freeze([
  "run.created",
  "run.session_resolved",
  "run.package_loaded",
  "run.permission_boundary_compiled",
  "run.context_packed",
  "run.worker_scheduled",
  "run.started",
  "message.delta",
  "message.completed",
  "model.call.started",
  "tool.call.started",
  "tool.call.completed",
  "tool.call.failed",
  "tool.call.denied",
  "permission.decision.recorded",
  "artifact.created",
  "run.waiting_for_confirmation",
  "run.succeeded",
  "run.failed",
  "run.cancelled",
  "run.expired"
] as const);

export const WaggleModules = Object.freeze([
  "Control Plane API",
  "Run Runtime",
  "Runner Worker Pool",
  "PI Runtime Adapter",
  "Product Integration Registry",
  "Agent Package Registry",
  "Agent Session Registry",
  "Tool Registry",
  "Tool Proxy",
  "RunPermissionBoundary Compiler",
  "Execution Environment Manager",
  "Sandbox Profile Manager",
  "Memory Service",
  "Context Packager",
  "Storage Repositories",
  "Model Gateway",
  "Event Stream",
  "Run Trace",
  "Eval Runner",
  "Change Proposal Service",
  "Release Manager",
  "Audit Log",
  "Developer Console"
] as const);

export const WaggleCoreObjects = Object.freeze([
  "ProductIntegration",
  "AgentPackage",
  "AgentSession",
  "AgentRun",
  "RunPermissionBoundary",
  "RunnerWorker",
  "ExecutionEnvironment",
  "SandboxProfile",
  "Tool Proxy",
  "RunEvent",
  "TraceEvent",
  "AuditRecord"
] as const);

export const WaggleApiSurface = Object.freeze({
  productIntegrations: [
    "POST /waggle/v1/product-integrations",
    "GET /waggle/v1/product-integrations/{productId}",
    "PATCH /waggle/v1/product-integrations/{productId}",
    "GET /waggle/v1/product-integrations/{productId}/tools",
    "POST /waggle/v1/product-integrations/{productId}/verify"
  ],
  packages: [
    "POST /waggle/v1/packages",
    "GET /waggle/v1/packages",
    "GET /waggle/v1/packages/{packageId}",
    "POST /waggle/v1/packages/{packageId}/versions",
    "POST /waggle/v1/packages/{packageId}/versions/{version}/validate",
    "POST /waggle/v1/packages/{packageId}/versions/{version}/eval",
    "POST /waggle/v1/packages/{packageId}/versions/{version}/release",
    "POST /waggle/v1/packages/{packageId}/versions/{version}/rollback"
  ],
  sessions: [
    "POST /waggle/v1/sessions",
    "GET /waggle/v1/sessions/{sessionId}",
    "PATCH /waggle/v1/sessions/{sessionId}",
    "GET /waggle/v1/sessions/{sessionId}/messages",
    "GET /waggle/v1/sessions/{sessionId}/summary",
    "GET /waggle/v1/sessions/{sessionId}/environment",
    "GET /waggle/v1/sessions/{sessionId}/runs",
    "POST /waggle/v1/sessions/{sessionId}/compact",
    "POST /waggle/v1/sessions/{sessionId}/archive",
    "POST /waggle/v1/sessions/{sessionId}/close"
  ],
  runs: [
    "POST /waggle/v1/sessions/{sessionId}/runs",
    "GET /waggle/v1/runs/{runId}",
    "POST /waggle/v1/runs/{runId}/cancel",
    "GET /waggle/v1/runs/{runId}/events",
    "GET /waggle/v1/runs/{runId}/trace",
    "GET /waggle/v1/runs/{runId}/audit",
    "GET /waggle/v1/runs/{runId}/tool-calls",
    "GET /waggle/v1/runs/{runId}/permission-decisions",
    "GET /waggle/v1/runs/{runId}/run-permission-boundary",
    "POST /waggle/v1/runs/{runId}/confirmations"
  ],
  tools: [
    "GET /waggle/v1/tools",
    "GET /waggle/v1/tools/{toolName}",
    "POST /waggle/v1/tools/validate",
    "POST /waggle/v1/tools/explain-permission"
  ],
  explain: [
    "POST /waggle/v1/dev/explain/permission",
    "POST /waggle/v1/dev/explain/run-permission-boundary",
    "POST /waggle/v1/dev/explain/sandbox",
    "POST /waggle/v1/dev/explain/scheduler",
    "POST /waggle/v1/dev/explain/session-world",
    "POST /waggle/v1/dev/explain/tool-call"
  ]
} as const);

export const WaggleImplementationPhases = Object.freeze([
  "Contracts First",
  "Core Registry and Storage",
  "Session / Run Runtime",
  "RunPermissionBoundary",
  "Tool Proxy and Product Tool Provider",
  "Runtime Adapter and RunnerWorker",
  "Trace / Audit / Events / Callback",
  "Dev Console MVP",
  "First Product Integration",
  "Multi-product and coding scenarios"
] as const);

export const WaggleSecurityInvariants = Object.freeze([
  "Agent has no product service credential",
  "Agent has no direct database access",
  "Agent has no default shell",
  "Agent has no default arbitrary filesystem access",
  "Agent has no default arbitrary network access",
  "Agent cannot modify AgentPackage or permission policy",
  "Agent cannot mutate RunPermissionBoundary",
  "Tool call must pass schema validation, RunPermissionBoundary validation, Permission Guard, Trace, and Audit",
  "Product Backend owns user confirmation and final business writes"
] as const);

export function isKnownRiskLevel(riskLevel: unknown): riskLevel is RiskLevelValue {
  return Object.values(RiskLevel).includes(riskLevel as RiskLevelValue);
}
