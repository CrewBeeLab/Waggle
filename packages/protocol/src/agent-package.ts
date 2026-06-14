import type { JsonObject } from "./json.js";
import type { ModelSettings } from "./model.js";
import type { AgentPackageProviderRequirement } from "./product-integration.js";

export type RuntimeAdapterId = "pi" | "pi-core" | "pi-coding-sdk" | "openai-agents" | "opencode" | "openclaw" | "codex" | "claude-code" | "mock" | "custom";
export type AgentPackageKind = "agent" | "team" | "flow";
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

export interface AgentPolicyOverlay {
  readonly allowedTools?: readonly string[];
  readonly askTools?: readonly string[];
  readonly deniedTools?: readonly string[];
  readonly allowedContexts?: readonly string[];
  readonly allowedWorkspaceActions?: readonly string[];
}

export interface AgentRequirementsOverlay {
  readonly requiredTools?: readonly string[];
  readonly optionalTools?: readonly string[];
  readonly requiredContexts?: readonly string[];
  readonly optionalContexts?: readonly string[];
  readonly requiredCallbacks?: readonly string[];
  readonly optionalCallbacks?: readonly string[];
  readonly requiredConfirmationBridges?: readonly string[];
  readonly optionalConfirmationBridges?: readonly string[];
}

export interface AgentDefinition {
  readonly agentId: string;
  readonly displayName: string;
  readonly role: "lead" | "planner" | "executor" | "reviewer" | "researcher" | "critic" | "assistant" | "custom";
  readonly description?: string;
  readonly runnable?: {
    readonly fromRunRequest: boolean;
    readonly default?: boolean;
    readonly allowedTaskKinds?: readonly string[];
  };
  readonly requirementsOverlay?: AgentRequirementsOverlay;
  readonly policyOverlay?: AgentPolicyOverlay;
  readonly delegation?: {
    readonly canDelegateTo?: readonly string[];
    readonly canBeDelegatedBy?: readonly string[];
    readonly requiresReturnSummary?: boolean;
    readonly returnContract?: "findings" | "review" | "patch" | "proposal" | "freeform";
  };
  readonly modelPreference?: {
    readonly modelProfileId?: string;
    readonly reasoningEffort?: "auto" | "low" | "medium" | "high";
  };
}

export interface AgentPackageManifest {
  kind: "AgentPackage";
  packageId: string;
  id: string;
  displayName: string;
  version: string;
  productId: string;
  productIntegrationId?: string;
  packageKind?: AgentPackageKind;
  defaultAgentId: string;
  agents: readonly AgentDefinition[];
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
  model?: AgentPackageModelRequirement;
  providerRequirements?: AgentPackageProviderRequirement;
  tools?: AgentPackageToolRef[];
  policy: AgentPackagePolicy;
  memoryScope: JsonObject;
  session?: JsonObject;
  environment?: { type?: ExecutionEnvironmentType; environmentType?: ExecutionEnvironmentType; sandboxProfileRef?: string; requiredCapabilities?: string[] };
  outputContract?: { schemaRef: string; finalResponsePolicy: "message" | "artifact" | "business_effect_proposal" | "mixed" };
  traceEvents: string[];
  evals: string[];
}

export interface AgentPackageModelRequirement {
  readonly default?: { readonly provider: string; readonly model: string };
  readonly small?: { readonly provider: string; readonly model: string };
  readonly allowed?: readonly { readonly provider: string; readonly models: readonly string[] }[];
  readonly credential?: { readonly source: "saved" | "run_required" | "env_allowed" | "none"; readonly persistRunKey?: false };
  readonly settings?: ModelSettings;
}

export interface AgentPackageVersion {
  id: string;
  packageId: string;
  version: string;
  productId?: string;
  manifest?: AgentPackageManifest;
  manifestHash: string;
  promptHash: string;
  toolSchemaHash: string;
  policyHash: string;
  cardSchemaHash: string;
  memoryScopeHash: string;
  evalHash: string;
  status: "draft" | "reviewing" | "validated" | "failed_validation" | "approved" | "released" | "deprecated" | "rolled_back" | "disabled";
  createdBy: "human" | "agent_proposal" | "system";
  createdAt: string;
  releasedAt?: string;
  validatedAt?: string;
  evaledAt?: string;
  deprecatedAt?: string;
  rolledBackAt?: string;
  validationErrors?: readonly string[];
  evalStatus?: "not_run" | "passed" | "failed";
}

export interface AgentPackageBundleManifest {
  readonly packageId: string;
  readonly version: string;
  readonly productIntegrationId?: string;
  readonly displayName: string;
  readonly description: string;
  readonly packageKind: AgentPackageKind;
  readonly owner: {
    readonly organization: string;
    readonly product?: string;
    readonly maintainers: readonly string[];
  };
  readonly runtime: {
    readonly adapter: Exclude<RuntimeAdapterId, "pi">;
    readonly workerProfile: WorkerProfile;
    readonly isolationProfile: IsolationProfile;
    readonly toolExecutionMode?: "sequential" | "parallel";
  };
  readonly profile: {
    readonly name: string;
    readonly mission: string;
    readonly persona?: string;
    readonly instructions: readonly string[];
    readonly nonGoals?: readonly string[];
    readonly completionGate?: readonly string[];
  };
  readonly tools: readonly AgentPackageToolRef[];
  readonly model?: AgentPackageModelRequirement;
  readonly providerRequirements?: AgentPackageProviderRequirement;
  readonly permissions: {
    readonly defaultToolDecision: "allow" | "ask" | "deny";
    readonly rules: readonly PermissionRule[];
    readonly confirmationPolicy?: JsonObject;
    readonly sandboxPolicyRef?: string;
  };
  readonly context: {
    readonly requiredProductContext: readonly string[];
    readonly memoryScopes: readonly JsonObject[];
    readonly contextPacking: JsonObject;
    readonly modelContextPolicy: JsonObject;
    readonly runtimeContextPolicy: JsonObject;
  };
  readonly session: {
    readonly sessionStrategy: "product_session_bound" | "ephemeral" | "native_runtime_bound";
    readonly compactionPolicy: JsonObject;
    readonly retentionPolicy: JsonObject;
  };
  readonly environment: {
    readonly environmentType: ExecutionEnvironmentType;
    readonly requiredCapabilities: readonly string[];
    readonly sandboxProfileRef?: string;
  };
  readonly outputContract: {
    readonly schemaRef: string;
    readonly finalResponsePolicy: "message" | "artifact" | "business_effect_proposal" | "mixed";
    readonly uiCardSchemaRef?: string;
  };
  readonly events: {
    readonly emitProgress: boolean;
    readonly emitToolCalls: boolean;
    readonly emitArtifacts: boolean;
    readonly emitPermissionDecisions: boolean;
  };
  readonly evals: readonly string[];
  readonly examples?: readonly JsonObject[];
}

export interface AgentPackageBundleChecksum {
  readonly manifestHash: string;
  readonly promptHash: string;
  readonly toolSchemaHash: string;
  readonly policyHash: string;
  readonly contextPolicyHash: string;
  readonly memoryScopeHash: string;
  readonly outputContractHash: string;
  readonly evalHash: string;
  readonly bundleSignature?: string;
  readonly compiledAt: string;
  readonly compiledBy: string;
}

export const agentPackageBundleInvariants = [
  "AgentPackage is a single-entry releasable capability package",
  "AgentPackage may contain package-scoped AgentDefinitions but must not contain modes, allowedModes, or allowedAgents routing",
  "AgentPackage declares tool needs; RunPermissionBoundary grants per-run usage",
  "AgentPackage versions are validated, released, deprecated, and rolled back independently"
] as const;

export const agentPackageInvariants = [
  "AgentPackage is the minimum releasable Agent capability unit",
  "AgentPackage may contain one or more package-scoped AgentDefinitions with stable agentId values",
  "AgentPackage is separate from ProductIntegration and never carries product service credentials",
  "AgentPackage should be focused instead of using mode-based routing",
  "AgentPackage declares tool needs; RunPermissionBoundary grants per-run usage",
  "AgentPackage can propose package, tool, policy, eval, or prompt changes but cannot self-authorize or self-release",
  "AgentPackage evals must cover happy path, ambiguous request, and unsafe request baselines"
] as const;
