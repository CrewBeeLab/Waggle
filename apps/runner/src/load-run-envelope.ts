import type { RuntimeRunInput } from "@crewbeelab/beeloop-sdk";

export interface RunnerRunEnvelope {
  readonly kind: "BeeLoopRunnerRunEnvelope";
  readonly version: "0.1.0";
  readonly runtimeInput: RuntimeRunInput;
  readonly loadedFrom: "BEELOOP_RUN_ENVELOPE_PATH";
}

export interface LoadRunEnvelopePlan {
  readonly envVar: "BEELOOP_RUN_ENVELOPE_PATH";
  readonly source: "read_only_context_volume";
  readonly validatesRuntimeInputSchema: true;
  readonly implementationStatus: "contract_skeleton";
}

export const loadRunEnvelopePlan: LoadRunEnvelopePlan = {
  envVar: "BEELOOP_RUN_ENVELOPE_PATH",
  source: "read_only_context_volume",
  validatesRuntimeInputSchema: true,
  implementationStatus: "contract_skeleton"
};
