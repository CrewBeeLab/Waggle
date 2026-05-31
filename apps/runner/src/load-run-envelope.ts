import type { RuntimeRunInput } from "@crewbeelab/waggle-protocol";

export interface RunnerRunEnvelope {
  readonly kind: "WaggleRunnerRunEnvelope";
  readonly runtimeInput: RuntimeRunInput;
  readonly loadedFrom: "WAGGLE_RUN_ENVELOPE_PATH";
}

export interface LoadRunEnvelopePlan {
  readonly envVar: "WAGGLE_RUN_ENVELOPE_PATH";
  readonly source: "read_only_context_volume";
  readonly validatesRuntimeInputSchema: true;
  readonly implementationStatus: "contract_skeleton";
}

export const loadRunEnvelopePlan: LoadRunEnvelopePlan = {
  envVar: "WAGGLE_RUN_ENVELOPE_PATH",
  source: "read_only_context_volume",
  validatesRuntimeInputSchema: true,
  implementationStatus: "contract_skeleton"
};
