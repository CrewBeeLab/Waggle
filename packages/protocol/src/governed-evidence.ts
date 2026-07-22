import type { ProjectArtifactKind, ProjectArtifactStatus } from "./project.js";

export type GovernedEvidenceOutcome = "pending" | "succeeded" | "failed" | "cancelled" | "expired";
export type GovernedEvidenceValidationStatus = "pending" | "passed" | "failed" | "not_available";
export type GovernedEvidenceStage = "accepted" | "preparing" | "executing" | "governed_tool_use" | "waiting_for_approval" | "finalizing" | "terminal";
export type GovernedEvidenceDetailStatus = "pending" | "passed" | "failed" | "denied" | "not_available" | "available";

export interface GovernedEvidenceResourceScope {
  readonly projectId: string;
  readonly sessionId: string;
  readonly runId: string;
}

export interface GovernedEvidenceSummary {
  readonly outcome: GovernedEvidenceOutcome;
  readonly validation: GovernedEvidenceValidationStatus;
  readonly stageCount: number;
  readonly approvalCounts: { readonly required: number; readonly approved: number; readonly denied: number; readonly pending: number };
  readonly policyCounts: { readonly allowed: number; readonly confirmationRequired: number; readonly denied: number };
  readonly artifactCount: number;
  readonly changeCount: number;
}

export type GovernedEvidenceDetail =
  | { readonly kind: "stage"; readonly stage: GovernedEvidenceStage; readonly status: GovernedEvidenceDetailStatus; readonly occurredAt: string }
  | { readonly kind: "verification"; readonly category: "runtime_result" | "tool_execution" | "artifact_integrity" | "change_review"; readonly status: GovernedEvidenceValidationStatus; readonly count: number; readonly occurredAt: string }
  | { readonly kind: "decision"; readonly category: "approval" | "policy"; readonly outcome: "approved" | "denied" | "allowed" | "confirmation_required" | "pending"; readonly count: number; readonly occurredAt: string }
  | { readonly kind: "artifact"; readonly resource: "project_artifact_center"; readonly artifactKind: ProjectArtifactKind; readonly status: ProjectArtifactStatus; readonly occurredAt: string }
  | { readonly kind: "change"; readonly resource: "run_changes"; readonly status: "available"; readonly occurredAt: string };

export interface GovernedRunEvidenceResponse {
  readonly schemaVersion: "waggle.governed_evidence.v1";
  readonly capability: { readonly id: "governed_run_evidence"; readonly version: "v1" };
  readonly scope: GovernedEvidenceResourceScope;
  readonly status: GovernedEvidenceOutcome;
  readonly createdAt: string;
  readonly availableAt: string;
  readonly availability: "partial" | "complete";
  readonly summary: GovernedEvidenceSummary;
  readonly details: readonly GovernedEvidenceDetail[];
  readonly detailCount: number;
  readonly truncated: boolean;
  readonly nextCursor?: string;
  readonly retention: { readonly mode: "project_lifecycle"; readonly projectStatus: "active" };
  readonly redaction: {
    readonly secretsIncluded: false;
    readonly promptsIncluded: false;
    readonly rawTraceIncluded: false;
    readonly toolPayloadsIncluded: false;
    readonly fileContentIncluded: false;
    readonly internalExecutionIdsIncluded: false;
  };
}
