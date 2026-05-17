import type { JsonObject, RunRequest, RunStatus, RuntimeRunInput } from "@crewbeelab/beeloop-sdk";

export const runtimeOrchestrationStages = [
  "validate product caller outside runtime adapter",
  "load package version from Package Registry",
  "load ProductIntegration and ProductBoundary contracts",
  "load tool registry for package and product boundary",
  "compile package prompt and run permission boundary",
  "issue optional run-scoped capability token carrier when needed",
  "assign RunnerWorker and apply SandboxProfile policy",
  "pack BeeLoop-managed context",
  "invoke selected RuntimeAdapter inside runner",
  "route all runtime tool calls through RuntimeToolExecutor",
  "record trace and audit through RuntimeEventSink",
  "complete AgentRun and retain or dispose worker by lifecycle policy"
] as const;

export interface RuntimeOrchestrationPlan {
  readonly runId: string;
  readonly runtimeAdapter: "pi-core" | "pi-coding-sdk" | "custom" | "mock";
  readonly stageCount: number;
  readonly permissionOwner: "beeloop_core";
  readonly persistenceOwner: "beeloop_core";
  readonly productionDefaultAdapter: "pi-core";
  readonly debugAdapter: "pi-coding-sdk";
  readonly implementationStatus: "contract_skeleton";
}

export interface AgentRun {
  readonly id: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly status: RunStatus;
}

export interface CreateRunInput {
  readonly request: RunRequest;
}

export interface RunEvent {
  readonly runId: string;
  readonly type: string;
  readonly payload: JsonObject;
}

export interface RunResult {
  readonly finalText?: string;
  readonly usage?: JsonObject;
}

export interface RunError {
  readonly code: string;
  readonly message: string;
  readonly safeForUser: false;
}

export interface RunRuntime {
  createRun(input: CreateRunInput): Promise<AgentRun>;
  startRun(runId: string): Promise<void>;
  cancelRun(runId: string, reason: string): Promise<void>;
  appendEvent(event: RunEvent): Promise<void>;
  completeRun(runId: string, result: RunResult): Promise<void>;
  failRun(runId: string, error: RunError): Promise<void>;
}

export function createRuntimeOrchestrationPlan(input: Pick<RuntimeRunInput, "runId"> & { readonly runtimeAdapter?: RuntimeOrchestrationPlan["runtimeAdapter"] }): RuntimeOrchestrationPlan {
  return {
    runId: input.runId,
    runtimeAdapter: input.runtimeAdapter ?? "pi-core",
    stageCount: runtimeOrchestrationStages.length,
    permissionOwner: "beeloop_core",
    persistenceOwner: "beeloop_core",
    productionDefaultAdapter: "pi-core",
    debugAdapter: "pi-coding-sdk",
    implementationStatus: "contract_skeleton"
  };
}
