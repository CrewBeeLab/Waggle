import type { JsonObject } from "./json.js";
import type { ModelSelection } from "./model.js";
import type { ExecutionEnvironmentType } from "./agent-package.js";
import type { RunStatus } from "./run.js";
import type { SessionPermissionState } from "./run-permission-boundary.js";
import type { ModelRuntimeFailureCategory } from "./runtime.js";

export interface PackageRef {
  readonly id: string;
  readonly version: string;
}

export type AgentSessionStatus = "active" | "idle" | "archived";

/** Stable, product-safe status vocabulary for the latest Run in a Session list. */
export type PublicProjectSessionRunStatus = "idle" | "running" | "waiting_for_approval" | "succeeded" | "failed" | "cancelled" | "expired";

export interface PublicProjectSessionLatestRunSummary {
  /** Absent only when status is idle because the Session has no Runs. */
  readonly runId?: string;
  readonly status: PublicProjectSessionRunStatus;
  readonly updatedAt: string;
  readonly pendingConfirmationCount: number;
}

export interface AgentSessionRecord {
  readonly id: string;
  readonly projectId?: string;
  readonly productId: string;
  readonly productSessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly status: AgentSessionStatus;
  readonly environmentId: string;
  readonly currentWorkerId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt?: string;
  /** @deprecated Use archivedAt. Retained only for persisted historical records. */
  readonly closedAt?: string;
  readonly metadata?: JsonObject;
}

export interface PublicProjectSessionView {
  readonly sessionId: string;
  readonly id: string;
  readonly projectId?: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly status: AgentSessionStatus;
  readonly environmentId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt?: string;
  /** Server-derived from canonical Run and confirmation records. Never sourced from Session metadata. */
  readonly latestRunSummary?: PublicProjectSessionLatestRunSummary;
  readonly metadata?: JsonObject;
}

export interface ProjectSessionsResponse {
  readonly projectId: string;
  readonly sessions: readonly PublicProjectSessionView[];
}

export interface NativeRuntimeSessionRef {
  readonly runtime: "opencode" | "openclaw" | "codex" | "pi" | "custom";
  readonly nativeSessionId: string;
  readonly workerId?: string;
  readonly metadata: JsonObject;
}

export interface SandboxInstanceRef {
  readonly sandboxId: string;
  readonly profileRef: string;
  readonly scope: "tool" | "run" | "session" | "workspace" | "environment";
  readonly lifecycle: "ephemeral" | "session" | "workspace";
  readonly metadata: JsonObject;
}

export interface TraceRef {
  readonly id: string;
  readonly runId: string;
  readonly sequence: number;
}

export interface ExecutionEnvironmentRef {
  readonly environmentId: string;
  readonly type: ExecutionEnvironmentType;
  readonly ownerSessionId: string;
  readonly workspaceId: string;
  readonly lifecycle: "ephemeral" | "session" | "workspace" | "persistent";
  readonly metadata: JsonObject;
}

export interface SessionContext {
  readonly sessionId: string;
  readonly messages: readonly JsonObject[];
  readonly summaries: readonly JsonObject[];
  readonly memoryRefs: readonly string[];
  readonly productContextRefs: readonly string[];
  readonly toolCallHistoryRefs: readonly string[];
  readonly businessEffectRefs: readonly string[];
}

export interface AgentSessionWorld {
  readonly session: AgentSessionRecord;
  readonly context: SessionContext;
  readonly environment: ExecutionEnvironmentRef;
  readonly sandboxRefs: readonly (string | SandboxInstanceRef)[];
  readonly nativeRuntimeRefs: readonly NativeRuntimeSessionRef[];
  readonly permissionState: SessionPermissionState;
  readonly availableTools?: readonly JsonObject[];
  readonly recentTraceRefs?: readonly TraceRef[];
}

export interface AgentRunRecord {
  readonly id: string;
  readonly sessionId: string;
  readonly projectId?: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly requestedAgentPackageId?: string;
  readonly requestedAgentId?: string;
  readonly resolvedAgentPackageSource?: "request" | "session_binding" | "project_default" | "template_expanded_default" | "deployment_default" | "waggle_builtin_default";
  readonly resolvedAgentId?: string;
  readonly resolvedAgentSource?: "request" | "session_default" | "project_default" | "package_default" | "single_runnable_agent";
  readonly status: RunStatus;
  readonly inputRef: string;
  readonly model?: ModelSelection;
  readonly runModelSurfaceId?: string;
  readonly runPermissionBoundaryId?: string;
  readonly workspaceViewId?: string;
  readonly workerId?: string;
  readonly environmentId?: string;
  readonly idempotencyKey?: string;
  readonly createdAt: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly updatedAt?: string;
  readonly failure?: {
    readonly code: string;
    readonly category: ModelRuntimeFailureCategory | "runtime" | "cancelled" | "expired";
    readonly reason: string;
    readonly retryable: boolean;
    readonly upstreamStatus?: number;
    readonly providerCode?: string;
  };
  readonly resultSummary?: JsonObject;
  readonly metadata?: JsonObject;
}
