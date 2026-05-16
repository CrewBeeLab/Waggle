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
  readonly runtimeAdapter: "pi-core" | "pi-coding-sdk" | "custom" | "mock";
  readonly stageCount: number;
  readonly permissionOwner: "beeloop_core";
  readonly persistenceOwner: "beeloop_core";
  readonly productionDefaultAdapter: "pi-core";
  readonly debugAdapter: "pi-coding-sdk";
  readonly implementationStatus: "contract_skeleton";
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
