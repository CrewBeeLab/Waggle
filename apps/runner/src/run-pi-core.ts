import { PiCoreAdapter, type PiCoreAdapterDepsPlan, type PiCoreAdapterExecutionPlan } from "@crewbeelab/beeloop-runtime-pi";
import type { RunnerRunEnvelope } from "./load-run-envelope.js";

export interface RunPiCorePlan {
  readonly adapter: "pi-core";
  readonly productionDefault: true;
  readonly readsRunEnvelope: "BEELOOP_RUN_ENVELOPE_PATH";
  readonly constructsAgentContext: true;
  readonly constructsAgentTools: true;
  readonly emitsEventsThrough: "RuntimeEventSink";
  readonly executesPiCore: false;
  readonly implementationStatus: "contract_skeleton";
}

export const runPiCorePlan: RunPiCorePlan = {
  adapter: "pi-core",
  productionDefault: true,
  readsRunEnvelope: "BEELOOP_RUN_ENVELOPE_PATH",
  constructsAgentContext: true,
  constructsAgentTools: true,
  emitsEventsThrough: "RuntimeEventSink",
  executesPiCore: false,
  implementationStatus: "contract_skeleton"
};

export function createRunPiCoreExecutionPlan(envelope: RunnerRunEnvelope): PiCoreAdapterExecutionPlan {
  const deps: PiCoreAdapterDepsPlan = {
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    contextPackager: "BeeLoop Context Packager",
    modelGateway: "BeeLoop Model Gateway"
  };

  return new PiCoreAdapter(deps).createExecutionPlan(envelope.runtimeInput);
}
