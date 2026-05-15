import type { JsonObject } from "./json.js";

export interface ChangeProposal {
  id: string;
  proposalType: "skill" | "tool" | "prompt" | "policy" | "card_schema" | "eval";
  proposedBy: "agent" | "developer" | "admin";
  agentId: string;
  packageId: string;
  summary: string;
  rationale: string;
  diff: JsonObject;
  riskAssessment: string;
  requiredEvals: string[];
  status: "draft" | "needs_review" | "approved" | "rejected" | "released";
  createdAt: string;
}
