import { PiCoreAdapter, type PiCoreAdapterDepsPlan } from "@crewbeelab/waggle-runtime-pi";
import type { RuntimeAdapter, RuntimeExecutionResult } from "@crewbeelab/waggle-protocol";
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

export interface RunOnceWithEnvelopeOptions {
  readonly adapter?: RuntimeAdapter;
}

export interface RunOnceResult {
  readonly runId: string;
  readonly status: RuntimeExecutionResult["status"];
  readonly runtimeResult: RuntimeExecutionResult;
  readonly flushedEventSink: boolean;
}

export async function runOnceWithEnvelope(envelope: RunnerRunEnvelope, options: RunOnceWithEnvelopeOptions = {}): Promise<RunOnceResult> {
  const adapter = options.adapter ?? createRunnerPiAdapterPlan(envelope);
  const runtimeResult = await adapter.execute(envelope.runtimeInput);
  await envelope.runtimeInput.eventSink.flush?.();
  return {
    runId: envelope.runtimeInput.runId,
    status: runtimeResult.status,
    runtimeResult,
    flushedEventSink: true
  };
}
