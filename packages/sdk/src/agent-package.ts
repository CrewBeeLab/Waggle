import type { JsonObject } from "./json.js";

export type RuntimeAdapterId = "pi" | "pi-core" | "pi-coding-sdk" | "openai-agents" | "opencode" | "openclaw" | "codex" | "mock" | "custom";
export type AgentPackageKind = "agent" | "team" | "flow_entry";
export type WorkerProfile = "product_api" | "coding_workspace" | "native_harness" | "sandbox_job";
export type IsolationProfile = "product_api" | "workspace" | "native_harness" | "sandboxed" | "eval";
export type ExecutionEnvironmentType = "product_api" | "project_workspace" | "native_harness" | "sandbox" | "eval";

export interface AgentRuntimeContract {
  contract: string;
  adapter?: RuntimeAdapterId;
  preferredAdapter: RuntimeAdapterId;
  supportedAdapters: RuntimeAdapterId[];
  workerProfile?: WorkerProfile;
  isolationProfile?: IsolationProfile;
}

export interface AgentPackageToolRef {
  name: string;
  required: boolean;
  decision?: "allow" | "ask" | "deny";
  reason?: string;
}

export interface PermissionRule {
  match: {
    tool?: string;
    namespace?: string;
    effect?: string;
    riskLevel?: string;
    inputPattern?: string;
  };
  decision: "allow" | "ask" | "deny";
  reason: string;
  requiresHumanConfirmation?: boolean;
}

export interface AgentPackagePolicy {
  defaultDecision: "deny";
  deniedTools: string[];
  noSelfModification: boolean;
  requiresUserConfirmationForBusinessWrites: boolean;
  longTermMemoryWrites: "proposal_only";
  defaultToolDecision?: "allow" | "ask" | "deny";
  rules?: PermissionRule[];
}

export interface AgentPackageManifest {
  schemaVersion: "beeloop.agent-package.v0.5";
  kind: "AgentPackage";
  packageId: string;
  id: string;
  displayName: string;
  version: string;
  productId: string;
  productIntegrationId?: string;
  packageKind?: AgentPackageKind;
  runtime: AgentRuntimeContract;
  profile: {
    role: string;
    mission: string;
    nonGoals: string[];
    instructions?: string[];
  };
  toolManifest: {
    allowedTools: string[];
  };
  tools?: AgentPackageToolRef[];
  policy: AgentPackagePolicy;
  memoryScope: JsonObject;
  session?: JsonObject;
  environment?: { type?: ExecutionEnvironmentType; environmentType?: ExecutionEnvironmentType; sandboxProfileRef?: string; requiredCapabilities?: string[] };
  outputContract?: { schemaRef: string; finalResponsePolicy: "message" | "artifact" | "business_effect" | "mixed" };
  traceEvents: string[];
  evals: string[];
}

export interface AgentPackageVersion {
  id: string;
  packageId: string;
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
