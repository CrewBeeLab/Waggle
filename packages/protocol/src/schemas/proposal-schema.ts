import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const changeProposalSchemaDescriptor = createSdkSchemaDescriptor("ChangeProposal", "waggle.sdk.ChangeProposal");
export const businessEffectProposalSchemaDescriptor = createSdkSchemaDescriptor("BusinessEffectProposal", "waggle.sdk.BusinessEffectProposal");
export const confirmationResultSchemaDescriptor = createSdkSchemaDescriptor("ConfirmationResult", "waggle.sdk.ConfirmationResult");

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
    runId: { type: "string" },
    productId: { type: "string" },
    workspaceId: { type: "string" },
    kind: { const: "business_effect_proposal" },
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
    requiresConfirmation: { const: true },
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
    createdAt: { type: "string" }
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
