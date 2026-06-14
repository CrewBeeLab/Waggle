import type { JsonObject } from "./json.js";
import type { ModelSelection, RunModelRequest } from "./model.js";
import type { CreateProjectRunRequest } from "./project.js";

export type RunStatus =
  | "created"
  | "project_resolved"
  | "workspace_resolved"
  | "session_resolved"
  | "package_loaded"
  | "permission_boundary_compiled"
  | "workspace_view_created"
  | "context_packed"
  | "worker_scheduled"
  | "running"
  | "waiting_for_tool"
  | "waiting_for_confirmation"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired";

export interface RunRequest extends Omit<CreateProjectRunRequest, "projectId"> {
  readonly projectId: string;
  readonly model?: ModelSelection;
  readonly modelRequest?: RunModelRequest;
  readonly context?: JsonObject;
  readonly contextPatch?: JsonObject;
}

export interface CreateSessionRunRequest {
  readonly sessionId: string;
  readonly agentId?: string;
  readonly agentPackageId?: string;
  /** @deprecated Use agentId. Accepted as a compatibility alias. */
  readonly requestedAgentId?: string;
  /** @deprecated Use agentPackageId. Accepted as a compatibility alias. */
  readonly requestedAgentPackageId?: string;
  readonly input: JsonObject;
  readonly contextPatch?: JsonObject;
  readonly model?: ModelSelection;
  readonly modelRequest?: RunModelRequest;
  readonly runOptions?: {
    readonly stream?: boolean;
    readonly idempotencyKey?: string;
  };
  readonly metadata?: JsonObject;
}
