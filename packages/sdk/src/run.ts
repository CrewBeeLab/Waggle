import type { JsonObject } from "./json.js";

export type RunStatus =
  | "created"
  | "queued"
  | "sandbox_starting"
  | "context_packing"
  | "running"
  | "waiting_tool"
  | "waiting_permission"
  | "waiting_product_confirmation"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired";

export interface RunRequest {
  agentId: string;
  mode: string;
  sessionId: string;
  workspaceId: string;
  actorUserId: string;
  input: JsonObject;
  context: JsonObject;
  packageRef: { id: string; version: string };
  callbackUrl: string;
}
