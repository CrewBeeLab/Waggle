import type { JsonObject } from "./json.js";

export type RunStatus =
  | "created"
  | "queued"
  | "validating"
  | "package_loading"
  | "policy_compiling"
  | "capability_issued"
  | "sandbox_starting"
  | "context_packing"
  | "running"
  | "waiting_tool"
  | "waiting_permission"
  | "waiting_product_confirmation"
  | "streaming"
  | "completed"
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
  packageRef: { id: string; version: string };
  callbackUrl?: string;
  callback?: { url: string; auth: "hmac" | "none" };
  idempotencyKey?: string;
}
