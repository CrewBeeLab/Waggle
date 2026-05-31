import type { JsonObject } from "./json.js";
import type { ModelSelection } from "./model.js";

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

export interface RunRequest {
  productId: string;
  sessionId: string;
  productSessionId?: string;
  workspaceId: string;
  actorUserId: string;
  input: JsonObject;
  context?: JsonObject;
  contextPatch?: JsonObject;
  model?: ModelSelection;
  callbackUrl?: string;
  callback?: { url: string; auth: "hmac" | "none" };
  idempotencyKey?: string;
}
