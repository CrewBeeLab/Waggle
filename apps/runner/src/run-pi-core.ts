import { PiCoreAdapter, type PiCoreAdapterDepsPlan, type PiCoreAdapterExecutionPlan } from "@crewbeelab/waggle-runtime-pi";
import type { RunnerRunEnvelope } from "./load-run-envelope.js";

export interface RunPiCorePlan {
  readonly adapter: "pi-core";
  readonly productionDefault: true;
  readonly readsRunEnvelope: "WAGGLE_RUN_ENVELOPE_PATH";
  readonly constructsAgentContext: true;
  readonly constructsAgentTools: true;
  readonly emitsEventsThrough: "RuntimeEventSink";
  readonly executesPiCore: true;
  readonly implementationStatus: "local_executable_pi_core_loop";
}

export const runPiCorePlan: RunPiCorePlan = {
  adapter: "pi-core",
  productionDefault: true,
  readsRunEnvelope: "WAGGLE_RUN_ENVELOPE_PATH",
  constructsAgentContext: true,
  constructsAgentTools: true,
  emitsEventsThrough: "RuntimeEventSink",
  executesPiCore: true,
  implementationStatus: "local_executable_pi_core_loop"
};

export function createRunPiCoreExecutionPlan(envelope: RunnerRunEnvelope): PiCoreAdapterExecutionPlan {
  const deps: PiCoreAdapterDepsPlan = {
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    contextPackager: "Waggle Context Packager",
    modelGateway: "Waggle Model Gateway"
  };

  return new PiCoreAdapter(deps).createExecutionPlan(envelope.runtimeInput);
}
