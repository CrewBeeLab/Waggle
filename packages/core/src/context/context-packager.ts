import type { JsonObject, MemoryRecord, RunRequest } from "@crewbeelab/waggle-protocol";
import { contextSectionIds } from "./context-section.js";

export const contextPackOrder = contextSectionIds;

export const forbiddenContextInputs = [
  "service token",
  "raw tool credentials",
  "database connection",
  "product source code",
  "Waggle source code",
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
  readonly modelContext?: readonly JsonObject[];
  readonly runtimeContext?: JsonObject;
  readonly redactionReport?: JsonObject;
}

export interface ContextPackager {
  pack(input: ContextPackInput): Promise<PackedContext>;
}

export function createContextPackPlan(input: ContextPackInput): ContextPackPlan {
  return {
    sessionId: input.runRequest.sessionId,
    packageId: typeof input.productContext.packageId === "string" ? input.productContext.packageId : "session.packageRef",
    workspaceId: input.runRequest.workspaceId,
    orderedSections: contextPackOrder,
    memoryRecordIds: input.memoryRecords.map((memoryRecord) => memoryRecord.id),
    tokenBudget: input.tokenBudget,
    longTermMemoryWriteMode: "proposal_only",
    implementationStatus: "contract_skeleton"
  };
}
