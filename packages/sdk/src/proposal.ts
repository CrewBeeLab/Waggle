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
