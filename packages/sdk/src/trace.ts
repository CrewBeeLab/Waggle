import type { JsonObject } from "./json.js";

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
