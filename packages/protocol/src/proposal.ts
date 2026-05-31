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

export interface BusinessEffectProposal {
  readonly id: string;
  readonly runId: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly kind: "business_effect_proposal";
  readonly summary: string;
  readonly actions: readonly ProposedBusinessAction[];
  readonly requiresConfirmation: true;
  readonly editable: boolean;
  readonly riskLevel: "low" | "medium" | "high" | "critical";
  readonly sourceRefs: readonly SourceRef[];
  readonly createdAt: string;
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
