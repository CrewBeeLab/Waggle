import type { JsonObject } from "./json.js";

export type RunEventType =
  | "run.created"
  | "run.session_resolved"
  | "run.package_loaded"
  | "run.permission_boundary_compiled"
  | "run.context_packed"
  | "run.worker_scheduled"
  | "run.started"
  | "message.delta"
  | "message.completed"
  | "tool.call_started"
  | "tool.permission_decision"
  | "tool.result"
  | "tool.error"
  | "business_effect.proposed"
  | "confirmation.received"
  | "tool.call.started"
  | "tool.call.completed"
  | "tool.call.failed"
  | "tool.call.denied"
  | "tool.call.delta"
  | "permission.decision.created"
  | "permission.decision.recorded"
  | "artifact.created"
  | "run.waiting_for_confirmation"
  | "confirmation.recorded"
  | "confirmation.requested"
  | "run.completed"
  | "run.succeeded"
  | "run.failed"
  | "run.cancelled"
  | "run.expired";

export interface RunEvent {
  readonly id: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly sequence: number;
  readonly type: RunEventType | (string & {});
  readonly timestamp: string;
  readonly payload: JsonObject;
  readonly visibility: "product" | "dev_console" | "internal";
}

export interface RunTraceEvent {
  id: string;
  runId: string;
  type: string;
  sequence: number;
  timestamp: string;
  actor: "system" | "runtime" | "agent" | "tool" | "permission_guard" | "model" | "product";
  payload: JsonObject;
  redactionLevel: "none" | "partial" | "full";
}
