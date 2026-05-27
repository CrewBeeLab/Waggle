import type { PermissionDecision as SdkPermissionDecision, RiskLevel as SdkRiskLevel } from "@crewbeelab/waggle-sdk";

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
  "run.waiting_product_confirmation",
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

export function isKnownRiskLevel(riskLevel: unknown): riskLevel is RiskLevelValue {
  return Object.values(RiskLevel).includes(riskLevel as RiskLevelValue);
}
