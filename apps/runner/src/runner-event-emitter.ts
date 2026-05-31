import type { JsonObject } from "@crewbeelab/waggle-protocol";

export type RunnerEventType = "runner.started" | "runner.payload_loaded" | "runner.pi_session_planned" | "runner.completed" | "runner.failed";

export interface RunnerEventEnvelope {
  readonly type: RunnerEventType;
  readonly runId: string;
  readonly sequence: number;
  readonly emittedAt: string;
  readonly payload: JsonObject;
}

export interface RunnerEventEmitterPlan {
  readonly channel: "control_plane_event_stream";
  readonly transport: "sandbox_to_control_plane";
  readonly redaction: "summary_only";
  readonly implementationStatus: "contract_skeleton";
}

export const runnerEventEmitterPlan: RunnerEventEmitterPlan = {
  channel: "control_plane_event_stream",
  transport: "sandbox_to_control_plane",
  redaction: "summary_only",
  implementationStatus: "contract_skeleton"
};

export function createRunnerEventEnvelope(type: RunnerEventType, runId: string, sequence: number, payload: JsonObject, emittedAt: Date | string = new Date()): RunnerEventEnvelope {
  return {
    type,
    runId,
    sequence,
    emittedAt: new Date(emittedAt).toISOString(),
    payload
  };
}
