import { PiRuntimeAdapter, type PiRuntimeAdapterDepsPlan } from "@crewbeelab/beeloop-runtime-pi";
import type { RunnerRunEnvelope } from "./load-run-envelope.js";
import { runnerServicesPlan } from "./runner-services.js";

export interface RunOncePlan {
  readonly entrypoint: "run_once";
  readonly loadsEnvelope: "BEELOOP_RUN_ENVELOPE_PATH";
  readonly createsRuntimeAdapter: "PiRuntimeAdapter";
  readonly flushesEventSink: true;
  readonly exitsNonZeroOnFailure: true;
  readonly implementationStatus: "contract_skeleton";
}

export const runOncePlan: RunOncePlan = {
  entrypoint: "run_once",
  loadsEnvelope: "BEELOOP_RUN_ENVELOPE_PATH",
  createsRuntimeAdapter: "PiRuntimeAdapter",
  flushesEventSink: true,
  exitsNonZeroOnFailure: true,
  implementationStatus: "contract_skeleton"
};

export function createRunnerPiAdapterPlan(_envelope: RunnerRunEnvelope): PiRuntimeAdapter {
  const deps: PiRuntimeAdapterDepsPlan = {
    toolExecutor: "RuntimeToolExecutor",
    eventSink: "RuntimeEventSink",
    packageLoader: "BeeLoop Package Registry compiled bundle",
    modelGateway: "BeeLoop Model Gateway"
  };

  return new PiRuntimeAdapter(deps);
}
