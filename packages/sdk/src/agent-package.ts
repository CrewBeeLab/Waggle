import type { JsonObject } from "./json.js";

export type RuntimeAdapterId = "pi" | "opencode" | "custom";

export interface AgentRuntimeContract {
  contract: string;
  preferredAdapter: RuntimeAdapterId;
  supportedAdapters: RuntimeAdapterId[];
}

export interface AgentModeDefinition {
  id: string;
  description: string;
  allowedTools: string[];
  allowBusinessWrites: boolean;
  confirmationBoundary: string;
  uiCards: string[];
}

export interface AgentPackagePolicy {
  defaultDecision: "deny";
  deniedTools: string[];
  noSelfModification: boolean;
  requiresUserConfirmationForBusinessWrites: boolean;
  longTermMemoryWrites: "proposal_only";
}

export interface AgentPackageManifest {
  kind: "AgentPackage";
  id: string;
  displayName: string;
  version: string;
  productId: string;
  runtime: AgentRuntimeContract;
  profile: {
    role: string;
    mission: string;
    nonGoals: string[];
  };
  toolManifest: {
    allowedTools: string[];
  };
  modes: AgentModeDefinition[];
  policy: AgentPackagePolicy;
  memoryScope: JsonObject;
  traceEvents: string[];
  evals: string[];
}

export interface AgentPackageVersion {
  id: string;
  packageId: string;
  agentId: string;
  version: string;
  productId?: string;
  manifestHash: string;
  promptHash: string;
  toolSchemaHash: string;
  policyHash: string;
  cardSchemaHash: string;
  memoryScopeHash: string;
  evalHash: string;
  status: "draft" | "reviewing" | "approved" | "released" | "deprecated" | "rolled_back";
  createdBy: "human" | "agent_proposal" | "system";
  createdAt: string;
  releasedAt?: string;
}
