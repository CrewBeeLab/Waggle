import type { ExecutionEnvironmentType, IsolationProfile, RuntimeAdapterId, WorkerProfile } from "./agent-package.js";
import type { PackageRef } from "./session.js";
import type { RiskLevel } from "./tool.js";

export interface RunnerWorkerPoolManifest {
  readonly poolId: string;
  readonly workerProfile: WorkerProfile;
  readonly runtimeAdapters: readonly RuntimeAdapterId[];
  readonly isolationProfiles: readonly IsolationProfile[];
  readonly maxConcurrentRuns: number;
  readonly sessionAffinity: "none" | "soft" | "required";
  readonly environmentAffinity: "none" | "workspace" | "native_session";
  readonly resourceClass: "small" | "medium" | "large" | "gpu";
  readonly healthCheckIntervalMs?: number;
}

export interface RunnerSchedulingInput {
  readonly runId: string;
  readonly sessionId: string;
  readonly packageRef: PackageRef;
  readonly runtimeAdapter: RuntimeAdapterId;
  readonly workerProfile: WorkerProfile;
  readonly isolationProfile: IsolationProfile;
  readonly environmentType: ExecutionEnvironmentType;
  readonly riskLevel: RiskLevel;
  readonly requiresSessionAffinity: boolean;
  readonly requiresNativeHarness: boolean;
  readonly runPermissionBoundaryId?: string;
}

export interface RunnerWorkerRecord {
  readonly workerId: string;
  readonly poolId: string;
  readonly workerProfile: WorkerProfile;
  readonly status: "starting" | "idle" | "busy" | "draining" | "stopped";
  readonly activeSessionIds: readonly string[];
  readonly activeRunIds: readonly string[];
  readonly environmentRefs: readonly string[];
}
