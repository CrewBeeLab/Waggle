import type { JsonObject } from "./json.js";
import type { ModelSelection } from "./model.js";
import type { ProjectRunRef } from "./project.js";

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

export interface RunRequest extends ProjectRunRef {
  /**
   * @deprecated v0.7 migration compatibility. Public integrations should use
   * projectId or project.externalRef; Waggle resolves workspaceId internally.
   */
  productId: string;
  sessionId: string;
  productSessionId?: string;
  /** @deprecated Internal execution/debug scope; not a public integration requirement. */
  workspaceId: string;
  actorUserId: string;
  agentPackageId?: string;
  input: JsonObject;
  context?: JsonObject;
  contextPatch?: JsonObject;
  model?: ModelSelection;
  callbackUrl?: string;
  callback?: { url: string; auth: "hmac" | "none" };
  idempotencyKey?: string;
}
