import type { RuntimeRunInput } from "@crewbeelab/waggle-protocol";
import { PiCodingSdkAdapter, type PiCodingSdkAdapterExecutionPlan } from "./pi-coding-sdk-adapter.js";
import { PiCoreAdapter, type PiCoreAdapterExecutionPlan } from "./pi-core-adapter.js";

export type PiRuntimeAdapterLayer = "core" | "coding_sdk";

export interface PiRuntimeAdapterDepsPlan {
  readonly toolExecutor: "RuntimeToolExecutor";
  readonly eventSink: "RuntimeEventSink";
  readonly packageLoader: "Waggle Package Registry compiled bundle";
  readonly contextPackager: "Waggle Context Packager";
  readonly modelGateway: "Waggle Model Gateway";
}

export interface PiRuntimeAdapterSelectionPlan {
  readonly runtimeAdapter: "pi";
  readonly productionAdapter: "pi-core";
  readonly debugAdapter: "pi-coding-sdk";
  readonly defaultLayer: "core";
  readonly selectedLayer: PiRuntimeAdapterLayer;
  readonly selectedPlan: PiCoreAdapterExecutionPlan | PiCodingSdkAdapterExecutionPlan;
  readonly implementationStatus: "contract_skeleton";
}

export class PiRuntimeAdapter {
  readonly id = "pi";
  readonly productionAdapter = "pi-core";
  readonly debugAdapter = "pi-coding-sdk";
  readonly implementationStatus = "contract_skeleton";

  constructor(readonly deps: PiRuntimeAdapterDepsPlan) {}

  createExecutionPlan(input: RuntimeRunInput, layer: PiRuntimeAdapterLayer = "core"): PiRuntimeAdapterSelectionPlan {
    const selectedPlan = layer === "core"
      ? new PiCoreAdapter({
        toolExecutor: this.deps.toolExecutor,
        eventSink: this.deps.eventSink,
        contextPackager: this.deps.contextPackager,
        modelGateway: this.deps.modelGateway
      }).createExecutionPlan(input)
      : new PiCodingSdkAdapter({
        toolExecutor: this.deps.toolExecutor,
        eventSink: this.deps.eventSink,
        packageLoader: this.deps.packageLoader,
        modelGateway: this.deps.modelGateway
      }).createExecutionPlan(input);

    return {
      runtimeAdapter: "pi",
      productionAdapter: "pi-core",
      debugAdapter: "pi-coding-sdk",
      defaultLayer: "core",
      selectedLayer: layer,
      selectedPlan,
      implementationStatus: "contract_skeleton"
    };
  }
}

export const defaultPiRuntimeAdapterPlan = {
  id: "pi-core",
  kind: "pi-core",
  factory: "PiCoreAdapter",
  productionDefault: true,
  implementationStatus: "contract_skeleton"
} as const;

export const devPiRuntimeAdapterPlan = {
  id: "pi-coding-sdk",
  kind: "pi-coding-sdk",
  factory: "PiCodingSdkAdapter",
  productionDefault: false,
  implementationStatus: "contract_skeleton"
} as const;

export const defaultPiRuntimeAdapter = defaultPiRuntimeAdapterPlan;

export const devPiRuntimeAdapter = devPiRuntimeAdapterPlan;
