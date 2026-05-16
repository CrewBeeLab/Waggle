import { PiCoreAdapter, type PiCoreAdapterDepsPlan } from "@crewbeelab/beeloop-runtime-pi";
import type { RunnerRunEnvelope } from "./load-run-envelope.js";
import { runnerServicesPlan } from "./runner-services.js";

export interface RunOncePlan {
  readonly entrypoint: "run_once";
  readonly loadsEnvelope: "BEELOOP_RUN_ENVELOPE_PATH";
  readonly createsRuntimeAdapter: "PiCoreAdapter";
  readonly productionAdapterLayer: "pi-core";
  readonly debugAdapterLayer: "pi-coding-sdk";
  readonly flushesEventSink: true;
  readonly exitsNonZeroOnFailure: true;
  readonly implementationStatus: "contract_skeleton";
}

export const runOncePlan: RunOncePlan = {
  entrypoint: "run_once",
  loadsEnvelope: "BEELOOP_RUN_ENVELOPE_PATH",
  createsRuntimeAdapter: "PiCoreAdapter",
  productionAdapterLayer: "pi-core",
  debugAdapterLayer: "pi-coding-sdk",
  flushesEventSink: true,
  exitsNonZeroOnFailure: true,
  implementationStatus: "contract_skeleton"
};

export function createRunnerPiAdapterPlan(_envelope: RunnerRunEnvelope): PiCoreAdapter {
  const deps: PiCoreAdapterDepsPlan = {
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    contextPackager: "BeeLoop Context Packager",
    modelGateway: "BeeLoop Model Gateway"
  };

  return new PiCoreAdapter(deps);
}
