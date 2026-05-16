import type {
  RuntimeAdapter as SdkRuntimeAdapter,
  RuntimeAdapterKind,
  RuntimeExecutionInput,
  RuntimeExecutionResult,
  RuntimeEventSink,
  RuntimeToolExecutor
} from "@crewbeelab/beeloop-sdk";

export type { RuntimeAdapterKind, RuntimeExecutionInput, RuntimeExecutionResult, RuntimeEventSink, RuntimeToolExecutor };

export interface RuntimeAdapter extends SdkRuntimeAdapter {
  readonly kind: RuntimeAdapterKind;
  execute(input: RuntimeExecutionInput): Promise<RuntimeExecutionResult>;
  abort?(runId: string, reason: string): Promise<void>;
}

export interface RuntimeAdapterContractPlan {
  readonly owner: "beeloop_core";
  readonly adapterKinds: readonly RuntimeAdapterKind[];
  readonly toolExecutorBoundary: "RuntimeToolExecutor";
  readonly eventSinkBoundary: "RuntimeEventSink";
  readonly runtimePiDependencyAllowedInCore: false;
  readonly implementationStatus: "contract_skeleton";
}

export const runtimeAdapterContractPlan: RuntimeAdapterContractPlan = {
  owner: "beeloop_core",
  adapterKinds: ["pi-core", "pi-coding-sdk", "mock", "custom"],
  toolExecutorBoundary: "RuntimeToolExecutor",
  eventSinkBoundary: "RuntimeEventSink",
  runtimePiDependencyAllowedInCore: false,
  implementationStatus: "contract_skeleton"
};
