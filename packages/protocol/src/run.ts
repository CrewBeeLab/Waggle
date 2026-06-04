import type { JsonObject } from "./json.js";
import type { ModelSelection } from "./model.js";
import type { CreateProjectRunRequest } from "./project.js";

export type RunStatus =
  | "created"
  | "session_resolved"
  | "package_loaded"
  | "permission_boundary_compiled"
  | "context_packed"
  | "worker_scheduled"
  | "running"
  | "waiting_for_tool"
  | "waiting_for_confirmation"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired";

export interface RunRequest extends CreateProjectRunRequest {
  readonly model?: ModelSelection;
  readonly context?: JsonObject;
  readonly contextPatch?: JsonObject;
}
