import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const changeProposalSchemaDescriptor = createSdkSchemaDescriptor("ChangeProposal", "beeloop.sdk.ChangeProposal.v0.5");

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
