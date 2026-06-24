import type { JsonObject } from "./json.js";

export type RunEventSource = "control_plane" | "runtime" | "model" | "tool_proxy" | "workspace_guard" | "provider" | "user" | "system";

export type RunEventVisibility = "user" | "developer" | "audit" | "product" | "dev_console" | "internal";

export type RunEventRedactionLevel = "none" | "partial" | "full";

export interface RunEventCorrelation {
  readonly messageId?: string;
  readonly messagePartId?: string;
  readonly toolCallId?: string;
  readonly permissionDecisionId?: string;
  readonly confirmationId?: string;
  readonly workspaceOperationId?: string;
  readonly diffId?: string;
  readonly artifactId?: string;
  readonly proposalId?: string;
  readonly runProviderSurfaceId?: string;
  readonly runPermissionBoundaryId?: string;
}

export type RunEventType =
  | "run.created"
  | "run.session_resolved"
  | "run.package_loaded"
  | "run.permission_boundary_compiled"
  | "run.context_packed"
  | "run.worker_scheduled"
  | "run.started"
  | "run.loop.phase_changed"
  | "message.part.started"
  | "message.part.delta"
  | "message.part.completed"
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
  | "tool.call.input.available"
  | "tool.call.output.delta"
  | "tool.call.delta"
  | "permission.decision.created"
  | "permission.decision.recorded"
  | "permission.decision"
  | "artifact.created"
  | "workspace.operation.recorded"
  | "diff.created"
  | "run.waiting_for_confirmation"
  | "confirmation.recorded"
  | "confirmation.requested"
  | "confirmation.required"
  | "confirmation.resolved"
  | "run.completed"
  | "run.succeeded"
  | "run.failed"
  | "run.cancelled"
  | "run.expired";

export interface RunEvent {
  readonly id: string;
  readonly eventId?: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly projectId?: string;
  readonly sequence: number;
  readonly type: RunEventType | (string & {});
  readonly timestamp: string;
  readonly payload: JsonObject;
  readonly source?: RunEventSource;
  readonly visibility: RunEventVisibility;
  readonly redactionLevel?: RunEventRedactionLevel;
  readonly correlation?: RunEventCorrelation;
  readonly schemaVersion?: "waggle.run_event.v1.1" | (string & {});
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
