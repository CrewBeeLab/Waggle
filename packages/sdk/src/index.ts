export type JsonObject = Record<string, unknown>;
export type JsonSchema = JsonObject;

export type PermissionDecision = "allow" | "ask" | "deny";
export type RiskLevel = "low" | "medium" | "high" | "critical" | "system";
export type RuntimeAdapterId = "pi" | "opencode" | "custom";

export type RunStatus =
  | "created"
  | "queued"
  | "sandbox_starting"
  | "context_packing"
  | "running"
  | "waiting_tool"
  | "waiting_permission"
  | "waiting_product_confirmation"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired";

export interface RunRequest {
  agentId: string;
  mode: string;
  sessionId: string;
  workspaceId: string;
  actorUserId: string;
  input: JsonObject;
  context: JsonObject;
  packageRef: { id: string; version: string };
  callbackUrl: string;
}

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
  product: string;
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
  manifestHash: string;
  promptHash: string;
  toolSchemaHash: string;
  policyHash: string;
  cardSchemaHash: string;
  memoryScopeHash: string;
  status: "draft" | "reviewing" | "approved" | "released" | "deprecated" | "rolled_back";
  createdBy: "human" | "agent_proposal" | "system";
  createdAt: string;
  releasedAt?: string;
}

export interface ToolDefinition<Input = unknown, Output = unknown> {
  name: string;
  version: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  requiredScope: string;
  riskLevel: RiskLevel;
  confirmationRequired: boolean;
  allowedAgents: string[];
  allowedModes: string[];
  resourceScopes: string[];
  implementationEndpoint: string;
  auditPolicy: string;
  timeoutMs: number;
  retryPolicy: { maxAttempts: number };
  effect: "read" | "propose" | "draft" | "event" | "write";
  directBusinessWrite: boolean;
  readonly __input?: Input;
  readonly __output?: Output;
}

export interface PermissionDecisionInput {
  runId: string;
  agentId: string;
  mode: string;
  packageVersion: string;
  workspaceId: string;
  actorUserId: string;
  toolName: string;
  toolInput: unknown;
  resourceRefs: JsonObject[];
  capabilityToken: string;
}

export interface PermissionDecisionOutput {
  decision: PermissionDecision;
  reason: string;
  matchedPolicy?: string;
  requiresConfirmation?: boolean;
  confirmationTarget?: "user" | "admin" | "product_backend";
  redactions?: JsonObject[];
}

export interface CapabilityToken {
  kind: "CapabilityToken";
  tokenId: string;
  runId: string;
  agentId: string;
  mode: string;
  workspaceId: string;
  actorUserId: string;
  allowedTools: string[];
  deniedTools: string[];
  issuedAt: string;
  expiresAt: string;
}

export interface MemoryRecord {
  id: string;
  scope: "run" | "session" | "user" | "workspace" | "agent" | "package";
  ownerUserId?: string;
  workspaceId?: string;
  agentId?: string;
  content: string;
  sourceType: "chat_summary" | "user_confirmed" | "tool_result" | "manual";
  sourceRef?: string;
  confidence: number;
  sensitivity: "normal" | "sensitive" | "secret";
  embeddingId?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  accessPolicy: JsonObject;
}

export interface RunTraceEvent {
  id: string;
  runId: string;
  type: string;
  sequence: number;
  timestamp: string;
  actor: "system" | "agent" | "tool" | "permission_guard" | "model" | "product";
  payload: JsonObject;
  redactionLevel: "none" | "partial" | "full";
}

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
