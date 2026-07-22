import type { JsonObject } from "./json.js";
import type { ModelRuntimeFailureCategory } from "./runtime.js";
import type { ArtifactRef, DiffRef, ToolCallPublicView, ToolPreview } from "./tool.js";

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
  | "run.progress"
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

export type RunProgressPhase = "preparing" | "model" | "tool" | "waiting_for_confirmation" | "finalizing";

export interface RunProgressPayload extends JsonObject {
  readonly phase: RunProgressPhase;
  readonly lastProgressAt: string;
}

export interface MessagePartStartedPayload extends JsonObject {
  readonly messageId: string;
  readonly messagePartId: string;
  readonly role: "assistant";
  readonly partType: "text" | "reasoning_summary" | "tool_preface" | "final";
  readonly renderHint?: "plain_streaming" | "markdown" | undefined;
}

export interface MessagePartDeltaPayload extends JsonObject {
  readonly messageId: string;
  readonly messagePartId: string;
  readonly delta: string;
  readonly deltaIndex: number;
}

export interface MessagePartCompletedPayload extends JsonObject {
  readonly messageId: string;
  readonly messagePartId: string;
  readonly finalText: string;
  readonly tokenCount?: number | undefined;
  readonly finishReason?: "stop" | "tool_call" | "length" | "cancelled" | "error" | undefined;
}

export interface ToolCallStartedPayload extends JsonObject {
  readonly toolCallId: string;
  readonly toolName: string;
  readonly effect: "read" | "propose" | "write" | "destructive" | "execute" | "external";
  readonly riskLevel: "low" | "medium" | "high" | "critical";
  readonly publicView: ToolCallPublicView;
}

export interface ToolCallInputAvailablePayload extends JsonObject {
  readonly toolCallId: string;
  readonly inputPreview: ToolPreview;
  readonly rawInputRef?: string | undefined;
}

export interface ToolCallOutputDeltaPayload extends JsonObject {
  readonly toolCallId: string;
  readonly outputPreviewDelta: ToolPreview;
  readonly streamKind?: "stdout" | "stderr" | "text" | "json_summary" | undefined;
}

export interface ToolCallCompletedPayload extends JsonObject {
  readonly toolCallId: string;
  readonly status: "succeeded";
  readonly durationMs: number;
  readonly publicView: ToolCallPublicView;
  readonly rawOutputRef?: string | undefined;
}

export interface PublicErrorSummary extends JsonObject {
  readonly message: string;
  readonly code?: string | undefined;
}

export interface RunFailedPayload extends JsonObject {
  readonly code: string;
  readonly category: ModelRuntimeFailureCategory | "runtime";
  readonly message: string;
  readonly reason: string;
  readonly retryable: boolean;
  readonly upstreamStatus?: number | undefined;
  readonly providerCode?: string | undefined;
}

export interface ToolCallFailedPayload extends JsonObject {
  readonly toolCallId: string;
  readonly status: "failed" | "denied";
  readonly durationMs?: number | undefined;
  readonly error: PublicErrorSummary;
  readonly publicView: ToolCallPublicView;
}

export interface ConfirmationRequiredPayload extends JsonObject {
  readonly confirmationId: string;
  readonly kind: "tool_permission" | "file_modification" | "shell_command" | "business_effect";
  readonly owner: "waggle" | "product";
  readonly title: string;
  readonly reason: string;
  readonly riskLevel: "medium" | "high" | "critical";
  readonly toolCallId?: string | undefined;
  readonly workspaceOperationId?: string | undefined;
  readonly diffRef?: DiffRef | undefined;
  readonly artifactRef?: ArtifactRef | undefined;
  readonly proposalId?: string | undefined;
  readonly requiredReview?: "diff" | "command" | "file" | "none" | undefined;
  readonly allowedDecisions: readonly ("approve_once" | "approve_always" | "deny" | "revise_via_chat")[];
}

export interface WorkspaceOperationRecordedPayload extends JsonObject {
  readonly workspaceOperationId: string;
  readonly toolCallId?: string | undefined;
  readonly operation: "read" | "search" | "write" | "patch" | "artifact_create" | "shell";
  readonly path?: string | undefined;
  readonly status: "recorded" | "staged" | "applied" | "reverted" | "failed";
}

export interface DiffCreatedPayload extends JsonObject {
  readonly diffId: string;
  readonly toolCallId?: string | undefined;
  readonly workspaceOperationId?: string | undefined;
  readonly changedFiles: readonly {
    readonly path: string;
    readonly status: "added" | "modified" | "deleted" | "renamed";
    readonly additions?: number | undefined;
    readonly deletions?: number | undefined;
    readonly contentAvailability?: "available" | "redacted" | "binary_unavailable" | "oversized_unavailable" | undefined;
    readonly redacted?: boolean | undefined;
    readonly binary?: boolean | undefined;
    readonly truncated?: boolean | undefined;
    readonly beforeHash?: string | null | undefined;
    readonly afterHash?: string | null | undefined;
    readonly unavailableReason?: string | undefined;
  }[];
  readonly additions?: number | undefined;
  readonly deletions?: number | undefined;
  readonly contentAvailable?: boolean | undefined;
  readonly snapshotHash?: string | undefined;
  readonly diffSummary: string;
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
