import type { JsonObject, RunTraceEvent } from "@crewbeelab/beeloop-sdk";

export type PiRuntimeEventKind = "pi.session.started" | "pi.message.delta" | "pi.tool.requested" | "pi.session.completed" | "pi.session.failed";

export interface PiRuntimeEventEnvelope {
  readonly kind: PiRuntimeEventKind;
  readonly runId: string;
  readonly sequence: number;
  readonly payload: JsonObject;
}

export interface PiEventBridgePlan {
  readonly bridge: "beeloop_event_bridge";
  readonly output: "BeeLoop RunTraceEvent";
  readonly productStream: "Control Plane events endpoint";
  readonly implementationStatus: "contract_skeleton";
}

export const piEventBridgePlan: PiEventBridgePlan = {
  bridge: "beeloop_event_bridge",
  output: "BeeLoop RunTraceEvent",
  productStream: "Control Plane events endpoint",
  implementationStatus: "contract_skeleton"
};

export function describePiEventTranslation(event: PiRuntimeEventEnvelope): Pick<RunTraceEvent, "runId" | "sequence" | "payload" | "redactionLevel"> {
  return {
    runId: event.runId,
    sequence: event.sequence,
    payload: event.payload,
    redactionLevel: "partial"
  };
}
