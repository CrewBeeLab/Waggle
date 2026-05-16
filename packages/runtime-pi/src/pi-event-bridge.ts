import type { JsonObject, RunTraceEvent } from "@crewbeelab/beeloop-sdk";

export type PiRuntimeEventKind = "pi.session.started" | "pi.message.delta" | "pi.tool.requested" | "pi.session.completed" | "pi.session.failed";

export type PiCoreEventName =
  | "agent_start"
  | "agent_end"
  | "turn_start"
  | "turn_end"
  | "message_start"
  | "message_update"
  | "message_end"
  | "tool_execution_start"
  | "tool_execution_update"
  | "tool_execution_end";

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
  readonly ordering: "monotonic_sequence_per_run";
  readonly durableMessageEvent: "message_end";
  readonly toolEventNames: readonly PiCoreEventName[];
  readonly implementationStatus: "contract_skeleton";
}

export const piEventBridgePlan: PiEventBridgePlan = {
  bridge: "beeloop_event_bridge",
  output: "BeeLoop RunTraceEvent",
  productStream: "Control Plane events endpoint",
  ordering: "monotonic_sequence_per_run",
  durableMessageEvent: "message_end",
  toolEventNames: ["tool_execution_start", "tool_execution_update", "tool_execution_end"],
  implementationStatus: "contract_skeleton"
};

export const piCoreEventToBeeLoopEvent = {
  agent_start: "run.agent_started",
  agent_end: "run.agent_completed",
  turn_start: "run.turn_started",
  turn_end: "run.turn_completed",
  message_start: "message.started",
  message_update: "message.delta",
  message_end: "message.completed",
  tool_execution_start: "tool.call.started",
  tool_execution_update: "tool.call.delta",
  tool_execution_end: "tool.call.completed_or_failed"
} as const satisfies Record<PiCoreEventName, string>;

export interface PiCoreEventEnvelope {
  readonly type: PiCoreEventName;
  readonly runId: string;
  readonly sequence: number;
  readonly payload: JsonObject;
}

export function describePiEventTranslation(event: PiRuntimeEventEnvelope): Pick<RunTraceEvent, "runId" | "sequence" | "payload" | "redactionLevel"> {
  return {
    runId: event.runId,
    sequence: event.sequence,
    payload: event.payload,
    redactionLevel: "partial"
  };
}

export function mapPiEventToBeeLoop(event: PiCoreEventEnvelope, timestamp: Date | string = new Date()): RunTraceEvent {
  return {
    id: `${event.runId}:${event.sequence}:${event.type}`,
    runId: event.runId,
    type: piCoreEventToBeeLoopEvent[event.type],
    sequence: event.sequence,
    timestamp: new Date(timestamp).toISOString(),
    actor: event.type.startsWith("tool_execution") ? "tool" : "runtime",
    payload: event.payload,
    redactionLevel: "partial"
  };
}
