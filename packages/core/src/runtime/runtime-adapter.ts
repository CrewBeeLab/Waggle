import type {
  JsonObject,
  RuntimeAdapter as SdkRuntimeAdapter,
  RuntimeAdapterKind,
  RuntimeExecutionInput,
  RuntimeExecutionResult,
  RuntimeEventSink,
  RuntimeTurnInput,
  RuntimeTurnResult,
  RuntimeToolExecutor
} from "@crewbeelab/beeloop-sdk";

export type { RuntimeAdapterKind, RuntimeExecutionInput, RuntimeExecutionResult, RuntimeEventSink, RuntimeTurnInput, RuntimeTurnResult, RuntimeToolExecutor };

export interface RuntimeAdapter extends SdkRuntimeAdapter {
  readonly kind: RuntimeAdapterKind;
  executeTurn?(input: RuntimeTurnInput): Promise<RuntimeTurnResult>;
  execute(input: RuntimeExecutionInput): Promise<RuntimeExecutionResult>;
  abort?(runId: string, reason: string): Promise<void>;
}

export interface RuntimeStartInput {
  readonly runId: string;
  readonly runtimeInput: RuntimeExecutionInput;
}

export interface RuntimeStartResult {
  readonly runId: string;
  readonly accepted: true;
  readonly metadata: JsonObject;
}

export interface RuntimeCancelInput {
  readonly runId: string;
  readonly reason: string;
}

export interface RuntimeAdapterHealth {
  readonly id: string;
  readonly healthy: boolean;
  readonly metadata: JsonObject;
}

export interface RuntimeAdapterLifecycleContract {
  readonly id: string;
  start(input: RuntimeStartInput): Promise<RuntimeStartResult>;
  cancel(input: RuntimeCancelInput): Promise<void>;
  health(): Promise<RuntimeAdapterHealth>;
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
    adapterKinds: ["pi-core", "pi-coding-sdk", "openai-agents", "opencode", "openclaw", "codex", "mock", "custom"],
  toolExecutorBoundary: "RuntimeToolExecutor",
  eventSinkBoundary: "RuntimeEventSink",
  runtimePiDependencyAllowedInCore: false,
  implementationStatus: "contract_skeleton"
};
