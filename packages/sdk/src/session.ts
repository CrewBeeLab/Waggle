import type { JsonObject } from "./json.js";
import type { ExecutionEnvironmentType } from "./agent-package.js";
import type { SessionPermissionState } from "./run-permission-boundary.js";

export interface PackageRef {
  readonly id: string;
  readonly version: string;
}

export type AgentSessionStatus = "active" | "idle" | "closed" | "archived";

export interface AgentSessionRecord {
  readonly id: string;
  readonly productId: string;
  readonly productSessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly status: AgentSessionStatus;
  readonly environmentId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface NativeRuntimeSessionRef {
  readonly runtime: "opencode" | "openclaw" | "codex" | "pi" | "custom";
  readonly nativeSessionId: string;
  readonly workerId?: string;
  readonly metadata: JsonObject;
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
  readonly sandboxRefs: readonly string[];
  readonly nativeRuntimeRefs: readonly NativeRuntimeSessionRef[];
  readonly permissionState: SessionPermissionState;
}

export interface AgentRunRecord {
  readonly id: string;
  readonly sessionId: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly status: string;
  readonly inputRef: string;
  readonly runPermissionBoundaryId?: string;
  readonly workerId?: string;
  readonly createdAt: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
}
