import { readFileSync } from "node:fs";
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
}

export const loadRunEnvelopePlan: LoadRunEnvelopePlan = {
  envVar: "WAGGLE_RUN_ENVELOPE_PATH",
  source: "read_only_context_volume",
  validatesRuntimeInputSchema: true
};

export class RunnerEnvelopeError extends Error {
  constructor(readonly code: "missing_envelope_path" | "invalid_envelope", message: string) {
    super(message);
    this.name = "RunnerEnvelopeError";
  }
}

export function loadRunEnvelopeFromEnv(env: NodeJS.ProcessEnv = process.env): RunnerRunEnvelope {
  const envelopePath = env.WAGGLE_RUN_ENVELOPE_PATH;
  if (envelopePath === undefined || envelopePath.length === 0) {
    throw new RunnerEnvelopeError("missing_envelope_path", "WAGGLE_RUN_ENVELOPE_PATH is required for run-once mode");
  }
  return loadRunEnvelopeFromPath(envelopePath);
}

export function loadRunEnvelopeFromPath(path: string): RunnerRunEnvelope {
  const value = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (!isRecord(value) || value.kind !== "WaggleRunnerRunEnvelope" || !isRecord(value.runtimeInput)) {
    throw new RunnerEnvelopeError("invalid_envelope", "Runner envelope must include kind=WaggleRunnerRunEnvelope and runtimeInput");
  }
  if (typeof value.runtimeInput.runId !== "string" || typeof value.runtimeInput.sessionId !== "string" || typeof value.runtimeInput.packageId !== "string") {
    throw new RunnerEnvelopeError("invalid_envelope", "Runner envelope runtimeInput must include runId, sessionId, and packageId");
  }
  return { kind: "WaggleRunnerRunEnvelope", runtimeInput: value.runtimeInput as unknown as RuntimeRunInput, loadedFrom: "WAGGLE_RUN_ENVELOPE_PATH" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
