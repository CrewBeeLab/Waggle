import type { JsonObject, MemoryRecord, RunRequest } from "@crewbeelab/beeloop-sdk";

export const contextPackOrder = [
  "system_safety_policy",
  "permission_policy",
  "product_boundary_policy",
  "agent_package_prompt",
  "current_user_instruction",
  "product_business_context",
  "session_summary",
  "approved_long_term_memory",
  "recent_tool_results"
] as const;

export const forbiddenContextInputs = [
  "service token",
  "raw tool credentials",
  "database connection",
  "product source code",
  "BeeLoop source code",
  "package writable path",
  "model provider raw key",
  "permission policy secret",
  "cross-product private context"
] as const;

export interface ContextPackInput {
  readonly runRequest: RunRequest;
  readonly productContext: JsonObject;
  readonly memoryRecords: readonly MemoryRecord[];
  readonly tokenBudget: number;
}

export interface ContextPackPlan {
  readonly sessionId: string;
  readonly packageId: string;
  readonly workspaceId: string;
  readonly orderedSections: typeof contextPackOrder;
  readonly memoryRecordIds: readonly string[];
  readonly tokenBudget: number;
  readonly longTermMemoryWriteMode: "proposal_only";
  readonly implementationStatus: "contract_skeleton";
}

export interface PackedContext {
  readonly sections: readonly JsonObject[];
  readonly summary: JsonObject;
  readonly tokenEstimate: number;
}

export interface ContextPackager {
  pack(input: ContextPackInput): Promise<PackedContext>;
}

export function createContextPackPlan(input: ContextPackInput): ContextPackPlan {
  return {
    sessionId: input.runRequest.sessionId,
    packageId: input.runRequest.packageRef.id,
    workspaceId: input.runRequest.workspaceId,
    orderedSections: contextPackOrder,
    memoryRecordIds: input.memoryRecords.map((memoryRecord) => memoryRecord.id),
    tokenBudget: input.tokenBudget,
    longTermMemoryWriteMode: "proposal_only",
    implementationStatus: "contract_skeleton"
  };
}
