import type { JsonObject } from "./json.js";

export interface ChangeProposal {
  id: string;
  proposalType: "package" | "tool" | "prompt" | "policy" | "card_schema" | "eval";
  proposedBy: "agent_package" | "developer" | "admin" | "product_backend";
  packageId: string;
  sessionId?: string;
  summary: string;
  rationale: string;
  diff: JsonObject;
  riskAssessment: string;
  requiredEvals: string[];
  status: "draft" | "needs_review" | "approved" | "rejected" | "released";
  createdAt: string;
}

export interface SourceRef {
  readonly type: "run" | "tool_call" | "artifact" | "trace" | "product_ref";
  readonly id: string;
}

export interface ProposedBusinessAction {
  readonly actionType: string;
  readonly targetRef?: string;
  readonly summary: string;
  readonly payload: JsonObject;
}

export type BusinessEffect =
  | { readonly effectId: string; readonly kind: "create"; readonly objectType: string; readonly draft: unknown; readonly userVisibleSummary: string }
  | { readonly effectId: string; readonly kind: "update"; readonly objectType: string; readonly objectRef: string; readonly before?: unknown; readonly after: unknown; readonly diffSummary: string }
  | { readonly effectId: string; readonly kind: "delete"; readonly objectType: string; readonly objectRef: string; readonly riskSummary: string }
  | { readonly effectId: string; readonly kind: "link" | "unlink" | "complete" | "archive"; readonly objectType: string; readonly objectRef: string; readonly payload: unknown; readonly userVisibleSummary: string };

export interface ProductUiProposalContract {
  readonly cardKind: string;
  readonly exposeToolNameToUser: false;
  readonly primaryActionLabel?: string;
  readonly secondaryActions?: readonly string[];
}

export interface EvidenceRef {
  readonly type: "run" | "tool_call" | "artifact" | "trace" | "proposal" | "confirmation" | "commit";
  readonly id: string;
}

export interface BusinessEffectProposal {
  readonly id: string;
  readonly proposalId?: string;
  readonly type?: "business_effect_proposal";
  readonly domain?: string;
  readonly runId: string;
  readonly projectId?: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly sessionId?: string;
  readonly agentPackageId?: string;
  readonly kind: "business_effect_proposal";
  readonly title?: string;
  readonly summary: string;
  readonly actions: readonly ProposedBusinessAction[];
  readonly effects?: readonly BusinessEffect[];
  readonly requiresConfirmation: true;
  readonly requiresProductConfirmation?: true;
  readonly confirmationOwner?: "product";
  readonly productUi?: ProductUiProposalContract;
  readonly editable: boolean;
  readonly riskLevel: "low" | "medium" | "high" | "critical";
  readonly sourceRefs: readonly SourceRef[];
  readonly evidenceRefs?: readonly EvidenceRef[];
  readonly confidence?: number;
  readonly status?: "proposed" | "superseded" | "approved" | "rejected" | "committed" | "expired";
  readonly createdAt: string;
  readonly expiresAt?: string;
}

export interface ProductConfirmationDecision {
  readonly confirmationId: string;
  readonly proposalId: string;
  readonly projectId: string;
  readonly runId: string;
  readonly actorRef: string;
  readonly decision: "approve" | "reject" | "revise_via_chat" | "expire";
  readonly productEventId: string;
  readonly decidedAt: string;
  readonly approvedEffects?: readonly BusinessEffect[];
  readonly rejectedEffects?: readonly string[];
  readonly revisionMessage?: string;
  readonly productAuditRef: string;
  readonly signature: string;
}

export interface ProductCommitResult {
  readonly proposalId: string;
  readonly confirmationId: string;
  readonly projectId: string;
  readonly runId: string;
  readonly productCommitId: string;
  readonly status: "committed" | "partially_committed" | "failed" | "rolled_back";
  readonly commitSummary: string;
  readonly productAuditRef: string;
  readonly committedAt: string;
  readonly payloadHash: string;
}

export interface ConfirmationResult {
  readonly proposalId: string;
  readonly decision: "confirmed" | "rejected" | "edited" | "expired";
  readonly confirmedBy: string;
  readonly productExecution?: {
    readonly status: "executed" | "skipped" | "failed";
    readonly businessEffectIds: readonly string[];
  };
  readonly metadata?: JsonObject;
}

export interface ConfirmationDecisionRequest {
  readonly decision: "approve" | "deny" | "confirmed" | "rejected" | "edited" | "expired";
  readonly confirmedBy?: string;
  readonly decidedBy?: string;
  readonly reason?: string;
  readonly metadata?: JsonObject;
}
