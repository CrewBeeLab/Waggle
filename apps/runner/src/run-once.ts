import { PiCoreAdapter, type PiCoreAdapterDepsPlan } from "@crewbeelab/waggle-runtime-pi";
import type { RunnerRunEnvelope } from "./load-run-envelope.js";
import { runnerServicesPlan } from "./runner-services.js";

export interface RunOncePlan {
  readonly entrypoint: "run_once";
  readonly loadsEnvelope: "WAGGLE_RUN_ENVELOPE_PATH";
  readonly createsRuntimeAdapter: "PiCoreAdapter";
  readonly productionAdapterLayer: "pi-core";
  readonly debugAdapterLayer: "pi-coding-sdk";
  readonly flushesEventSink: true;
  readonly exitsNonZeroOnFailure: true;
}

export const runOncePlan: RunOncePlan = {
  entrypoint: "run_once",
  loadsEnvelope: "WAGGLE_RUN_ENVELOPE_PATH",
  createsRuntimeAdapter: "PiCoreAdapter",
  productionAdapterLayer: "pi-core",
  debugAdapterLayer: "pi-coding-sdk",
  flushesEventSink: true,
  exitsNonZeroOnFailure: true
};

export function createRunnerPiAdapterPlan(_envelope: RunnerRunEnvelope): PiCoreAdapter {
  const deps: PiCoreAdapterDepsPlan = {
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    contextPackager: "Waggle Context Packager",
    modelGateway: "Waggle Model Gateway"
  };

  return new PiCoreAdapter(deps);
}
