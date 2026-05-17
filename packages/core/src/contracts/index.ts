import type { PermissionDecision as SdkPermissionDecision, RiskLevel as SdkRiskLevel } from "@crewbeelab/beeloop-sdk";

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
  "run.started",
  "context.packed",
  "model.call.started",
  "tool.call.requested",
  "permission.decision",
  "tool.call.executed",
  "tool.call.denied",
  "card.emitted",
  "memory.recalled",
  "memory.write.proposed",
  "artifact.proposed",
  "run.completed",
  "run.failed"
] as const);

export const BeeLoopV05Modules = Object.freeze([
  "Control Plane API",
  "Run Runtime",
  "Runner Worker Pool",
  "PI Runtime Adapter",
  "Product Integration Registry",
  "Agent Package Registry",
  "Agent Session Registry",
  "Tool Registry",
  "Tool Proxy",
  "Run Permission Boundary Compiler",
  "Capability Token Service (optional boundary carrier)",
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

/** @deprecated Use BeeLoopV05Modules. Kept as a compatibility alias for historical contract readers. */
export const BeeLoopV04Modules = BeeLoopV05Modules;
/** @deprecated Use BeeLoopV05Modules. Kept as a compatibility alias for historical contract readers. */
export const BeeLoopV03Modules = BeeLoopV05Modules;
/** @deprecated Use BeeLoopV05Modules. Kept as a compatibility alias for historical contract readers. */
export const BeeLoopV01Modules = BeeLoopV05Modules;

export function isKnownRiskLevel(riskLevel: unknown): riskLevel is RiskLevelValue {
  return Object.values(RiskLevel).includes(riskLevel as RiskLevelValue);
}
