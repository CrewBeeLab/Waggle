export type JsonObject = Record<string, unknown>;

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

export interface ToolDefinition {
  name: string;
  version: string;
  description: string;
  inputSchema: JsonObject;
  outputSchema: JsonObject;
  implementationType: "product_api" | "beeloop_builtin" | "external_adapter";
  endpoint?: string;
  riskLevel: "low" | "medium" | "high" | "system";
  requiredScopes: string[];
  allowedAgents: string[];
  allowedModes: string[];
  confirmation: {
    required: boolean;
    confirmationType?: "user" | "admin" | "product_backend";
  };
  rateLimit: { perRun: number; perMinute: number };
  timeoutMs: number;
  auditLevel: "summary" | "full" | "redacted";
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
  decision: "allow" | "ask" | "deny";
  reason: string;
  matchedPolicy: string;
  requiresConfirmation?: boolean;
  confirmationTarget?: "user" | "admin" | "product_backend";
  redactions?: JsonObject[];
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
