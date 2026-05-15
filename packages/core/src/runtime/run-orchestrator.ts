import type { RuntimeRunInput } from "@crewbeelab/beeloop-sdk";

export const runtimeOrchestrationStages = [
  "validate product caller outside runtime adapter",
  "load package version from Package Registry",
  "compile mode prompt and permission policy",
  "issue run-scoped capability token",
  "create disposable sandbox job",
  "pack BeeLoop-managed context",
  "invoke selected RuntimeAdapter inside runner",
  "route all runtime tool calls through RuntimeToolExecutor",
  "record trace and audit through RuntimeEventSink",
  "dispose runtime session and destroy sandbox"
] as const;

export interface RuntimeOrchestrationPlan {
  readonly runId: string;
  readonly runtimeAdapter: "pi" | "custom" | "opencode";
  readonly stageCount: number;
  readonly permissionOwner: "beeloop_core";
  readonly persistenceOwner: "beeloop_core";
  readonly implementationStatus: "contract_skeleton";
}

export function createRuntimeOrchestrationPlan(input: Pick<RuntimeRunInput, "runId"> & { readonly runtimeAdapter?: RuntimeOrchestrationPlan["runtimeAdapter"] }): RuntimeOrchestrationPlan {
  return {
    runId: input.runId,
    runtimeAdapter: input.runtimeAdapter ?? "pi",
    stageCount: runtimeOrchestrationStages.length,
    permissionOwner: "beeloop_core",
    persistenceOwner: "beeloop_core",
    implementationStatus: "contract_skeleton"
  };
}
