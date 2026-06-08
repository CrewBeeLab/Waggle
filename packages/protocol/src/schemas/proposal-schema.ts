import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const changeProposalSchemaDescriptor = createSdkSchemaDescriptor("ChangeProposal", "waggle.sdk.ChangeProposal");
export const businessEffectProposalSchemaDescriptor = createSdkSchemaDescriptor("BusinessEffectProposal", "waggle.sdk.BusinessEffectProposal");
export const confirmationResultSchemaDescriptor = createSdkSchemaDescriptor("ConfirmationResult", "waggle.sdk.ConfirmationResult");
export const confirmationDecisionRequestSchemaDescriptor = createSdkSchemaDescriptor("ConfirmationDecisionRequest", "waggle.sdk.ConfirmationDecisionRequest");
export const productConfirmationDecisionSchemaDescriptor = createSdkSchemaDescriptor("ProductConfirmationDecision", "waggle.sdk.ProductConfirmationDecision");
export const productCommitResultSchemaDescriptor = createSdkSchemaDescriptor("ProductCommitResult", "waggle.sdk.ProductCommitResult");

export const changeProposalJsonSchema = {
  $id: changeProposalSchemaDescriptor.id,
  type: "object",
  required: ["id", "proposalType", "proposedBy", "packageId", "summary", "rationale", "diff", "riskAssessment", "requiredEvals", "status", "createdAt"],
  properties: {
    id: { type: "string" },
    proposalType: { enum: ["package", "tool", "prompt", "policy", "card_schema", "eval"] },
    proposedBy: { enum: ["agent_package", "developer", "admin", "product_backend"] },
    packageId: { type: "string" },
    sessionId: { type: "string" },
    summary: { type: "string" },
    rationale: { type: "string" },
    diff: { type: "object" },
    riskAssessment: { type: "string" },
    requiredEvals: { type: "array" },
    status: { enum: ["draft", "needs_review", "approved", "rejected", "released"] },
    createdAt: { type: "string" }
  }
} satisfies JsonSchema;

export const businessEffectProposalJsonSchema = {
  $id: businessEffectProposalSchemaDescriptor.id,
  type: "object",
  required: ["id", "runId", "productId", "workspaceId", "kind", "summary", "actions", "requiresConfirmation", "editable", "riskLevel", "sourceRefs", "createdAt"],
  properties: {
    id: { type: "string" },
    proposalId: { type: "string" },
    type: { const: "business_effect_proposal" },
    domain: { type: "string" },
    runId: { type: "string" },
    projectId: { type: "string" },
    productId: { type: "string" },
    workspaceId: { type: "string" },
    sessionId: { type: "string" },
    agentPackageId: { type: "string" },
    kind: { const: "business_effect_proposal" },
    title: { type: "string" },
    summary: { type: "string" },
    actions: {
      type: "array",
      items: {
        type: "object",
        required: ["actionType", "summary", "payload"],
        properties: {
          actionType: { type: "string" },
          targetRef: { type: "string" },
          summary: { type: "string" },
          payload: { type: "object" }
        }
      }
    },
    effects: { type: "array", items: { type: "object" } },
    requiresConfirmation: { const: true },
    requiresProductConfirmation: { const: true },
    confirmationOwner: { const: "product" },
    productUi: {
      type: "object",
      required: ["cardKind", "exposeToolNameToUser"],
      properties: {
        cardKind: { type: "string" },
        exposeToolNameToUser: { const: false },
        primaryActionLabel: { type: "string" },
        secondaryActions: { type: "array", items: { type: "string" } }
      }
    },
    editable: { type: "boolean" },
    riskLevel: { enum: ["low", "medium", "high", "critical"] },
    sourceRefs: {
      type: "array",
      items: {
        type: "object",
        required: ["type", "id"],
        properties: {
          type: { enum: ["run", "tool_call", "artifact", "trace", "product_ref"] },
          id: { type: "string" }
        }
      }
    },
    evidenceRefs: { type: "array", items: { type: "object" } },
    confidence: { type: "number" },
    status: { enum: ["proposed", "superseded", "approved", "rejected", "committed", "expired"] },
    createdAt: { type: "string" },
    expiresAt: { type: "string" }
  }
} satisfies JsonSchema;

export const confirmationResultJsonSchema = {
  $id: confirmationResultSchemaDescriptor.id,
  type: "object",
  required: ["proposalId", "decision", "confirmedBy"],
  properties: {
    proposalId: { type: "string" },
    decision: { enum: ["confirmed", "rejected", "edited", "expired"] },
    confirmedBy: { type: "string" },
    productExecution: {
      type: "object",
      required: ["status", "businessEffectIds"],
      properties: {
        status: { enum: ["executed", "skipped", "failed"] },
        businessEffectIds: { type: "array", items: { type: "string" } }
      }
    },
    metadata: { type: "object" }
  }
} satisfies JsonSchema;

export const confirmationDecisionRequestJsonSchema = {
  $id: confirmationDecisionRequestSchemaDescriptor.id,
  type: "object",
  required: ["decision"],
  properties: {
    decision: { enum: ["approve", "deny", "confirmed", "rejected", "edited", "expired"] },
    confirmedBy: { type: "string" },
    decidedBy: { type: "string" },
    reason: { type: "string" },
    metadata: { type: "object" }
  }
} satisfies JsonSchema;

export const productConfirmationDecisionJsonSchema = {
  $id: productConfirmationDecisionSchemaDescriptor.id,
  type: "object",
  required: ["confirmationId", "proposalId", "projectId", "runId", "actorRef", "decision", "productEventId", "decidedAt", "productAuditRef", "signature"],
  properties: {
    confirmationId: { type: "string" },
    proposalId: { type: "string" },
    projectId: { type: "string" },
    runId: { type: "string" },
    actorRef: { type: "string" },
    decision: { enum: ["approve", "reject", "revise_via_chat", "expire"] },
    productEventId: { type: "string" },
    decidedAt: { type: "string" },
    approvedEffects: { type: "array", items: { type: "object" } },
    rejectedEffects: { type: "array", items: { type: "string" } },
    revisionMessage: { type: "string" },
    productAuditRef: { type: "string" },
    signature: { type: "string" }
  }
} satisfies JsonSchema;

export const productCommitResultJsonSchema = {
  $id: productCommitResultSchemaDescriptor.id,
  type: "object",
  required: ["proposalId", "confirmationId", "projectId", "runId", "productCommitId", "status", "commitSummary", "productAuditRef", "committedAt", "payloadHash"],
  properties: {
    proposalId: { type: "string" },
    confirmationId: { type: "string" },
    projectId: { type: "string" },
    runId: { type: "string" },
    productCommitId: { type: "string" },
    status: { enum: ["committed", "partially_committed", "failed", "rolled_back"] },
    commitSummary: { type: "string" },
    productAuditRef: { type: "string" },
    committedAt: { type: "string" },
    payloadHash: { type: "string" }
  }
} satisfies JsonSchema;
