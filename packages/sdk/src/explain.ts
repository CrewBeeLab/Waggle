import type { JsonObject } from "./json.js";
import type { PermissionDecision } from "./permission.js";
import type { PackageRef } from "./session.js";

export interface ExplainRuleRef {
  readonly source: "global_policy" | "product_integration" | "agent_package" | "tool_definition" | "workspace_permission" | "session_state" | "execution_environment" | "sandbox_profile" | "run_request" | "confirmation_policy" | "deployment_policy";
  readonly id: string;
  readonly summary: string;
}

export interface PermissionExplainResult {
  readonly runId?: string;
  readonly toolName: string;
  readonly decision: PermissionDecision;
  readonly reason: string;
  readonly matchedRules: readonly ExplainRuleRef[];
  readonly sanitizedDetails: JsonObject;
}

export interface RunPermissionBoundaryExplain {
  readonly runId: string;
  readonly runPermissionBoundaryId: string;
  readonly packageRef: PackageRef;
  readonly productId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly environmentRef: string;
  readonly summary: string;
  readonly sourceIntersections: readonly ExplainRuleRef[];
  readonly allowedTools: readonly string[];
  readonly askTools: readonly string[];
  readonly deniedTools: readonly string[];
  readonly policyHash: string;
  readonly toolSchemaHash?: string;
  readonly packageHash?: string;
  readonly boundaryHash?: string;
  readonly expiresAt: string;
}

export interface SandboxExplainResult {
  readonly runId?: string;
  readonly toolName?: string;
  readonly sandboxProfileRef: string;
  readonly shell: "deny" | "ask" | "allow";
  readonly filesystem: string;
  readonly network: string;
  readonly reasons: readonly ExplainRuleRef[];
}

export interface SchedulerExplainResult {
  readonly runId: string;
  readonly selectedPoolId?: string;
  readonly selectedWorkerId?: string;
  readonly consideredPools: readonly string[];
  readonly reasons: readonly ExplainRuleRef[];
}

export interface SessionWorldExplainResult {
  readonly sessionId: string;
  readonly packageRef: PackageRef;
  readonly contextRefs: readonly string[];
  readonly environmentRef: string;
  readonly sandboxRefs: readonly string[];
  readonly nativeRuntimeRefs: readonly string[];
  readonly permissionStateRefs: readonly string[];
}

export interface ToolCallExplainResult {
  readonly runId: string;
  readonly toolCallId: string;
  readonly toolName: string;
  readonly pipeline: readonly string[];
  readonly permission: PermissionExplainResult;
  readonly idempotencyKey?: string;
  readonly confirmationRequired: boolean;
  readonly redactionApplied: boolean;
  readonly traceRef?: string;
  readonly auditRef?: string;
}
