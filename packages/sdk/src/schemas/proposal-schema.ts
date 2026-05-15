import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const changeProposalSchemaDescriptor = createSdkSchemaDescriptor("ChangeProposal", "beeloop.sdk.ChangeProposal.v0.3");

export const changeProposalJsonSchema = {
  $id: changeProposalSchemaDescriptor.id,
  type: "object",
  required: ["id", "proposalType", "proposedBy", "agentId", "packageId", "summary", "rationale", "diff", "riskAssessment", "requiredEvals", "status", "createdAt"],
  properties: {
    id: { type: "string" },
    proposalType: { enum: ["skill", "tool", "prompt", "policy", "card_schema", "eval"] },
    proposedBy: { enum: ["agent", "developer", "admin"] },
    agentId: { type: "string" },
    packageId: { type: "string" },
    summary: { type: "string" },
    rationale: { type: "string" },
    diff: { type: "object" },
    riskAssessment: { type: "string" },
    requiredEvals: { type: "array" },
    status: { enum: ["draft", "needs_review", "approved", "rejected", "released"] },
    createdAt: { type: "string" }
  }
} satisfies JsonSchema;
