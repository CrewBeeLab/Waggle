import type { JsonObject } from "@crewbeelab/waggle-protocol";
import { createRunnerEventEnvelope, type RunnerEventEnvelope, type RunnerEventType } from "./runner-event-emitter.js";

export interface EmitRunEventPlan {
  readonly sink: "RuntimeEventSink to Control Plane";
  readonly sequence: "monotonic_per_run";
  readonly idempotency: "control_plane_callback_idempotent";
  readonly redaction: "summary_only";
  readonly implementationStatus: "contract_skeleton";
}

export const emitRunEventPlan: EmitRunEventPlan = {
  sink: "RuntimeEventSink to Control Plane",
  sequence: "monotonic_per_run",
  idempotency: "control_plane_callback_idempotent",
  redaction: "summary_only",
  implementationStatus: "contract_skeleton"
};

export function createEmitRunEventEnvelope(type: RunnerEventType, runId: string, sequence: number, payload: JsonObject): RunnerEventEnvelope {
  return createRunnerEventEnvelope(type, runId, sequence, payload);
}
