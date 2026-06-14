import type { SandboxRule } from "./sandbox-profile.js";
import type { JsonObject, JsonSchema } from "./json.js";
import type { ModelPermissionRules } from "./model.js";
import type { PackageRef } from "./session.js";

export type PermissionBoundaryDecision = "allow" | "ask" | "deny";

export interface ConfirmationRule {
  readonly tool?: string;
  readonly effect?: string;
  readonly target: "user" | "admin" | "product_backend";
  readonly reason: string;
}

export interface RunPermissionBoundary {
  readonly kind: "RunPermissionBoundary";
  readonly boundaryId: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageVersion: string;
  readonly rootAgentId?: string;
  readonly allowedAgentIds?: readonly string[];
  readonly agentRules?: Readonly<Record<string, {
    readonly allowedTools?: readonly string[];
    readonly askTools?: readonly string[];
    readonly deniedTools?: readonly string[];
    readonly allowedContexts?: readonly string[];
    readonly allowedWorkspaceActions?: readonly string[];
  }>>;
  readonly agentGraphHash?: string;
  readonly environmentRef: string;
  readonly allowedTools: readonly string[];
  readonly deniedTools: readonly string[];
  readonly askTools: readonly string[];
  readonly confirmationRules: readonly ConfirmationRule[];
  readonly providerRules?: ProviderPermissionRules;
  readonly modelRules?: ModelPermissionRules;
  readonly sandboxRules: readonly SandboxRule[];
  readonly auditRequired: boolean;
  readonly policyHash: string;
  readonly compiledAt: string;
  readonly expiresAt: string;
  readonly issuer?: string;
  readonly audience?: string;
  readonly signature?: string;
}

export interface ToolBoundaryRule {
  readonly tool: string;
  readonly namespace?: string;
  readonly effect?: string;
  readonly riskLevel?: string;
  readonly decision: PermissionBoundaryDecision;
  readonly reason: string;
  readonly inputConstraints?: JsonSchema | readonly JsonObject[];
  readonly outputRedaction?: string;
  readonly requiresHumanConfirmation?: boolean;
  readonly maxCallsPerRun?: number;
  readonly timeoutMs?: number;
}

export interface ProviderPermissionRules {
  readonly runProviderSurfaceId: string;
  readonly allowedTools: readonly string[];
  readonly deniedTools: readonly string[];
  readonly confirmationRequiredTools: readonly string[];
  readonly allowedContexts: readonly string[];
  readonly allowedCallbacks: readonly string[];
  readonly confirmationOwnerByTool: Readonly<Record<string, "waggle" | "product" | "none">>;
}

export interface RunPermissionBoundaryRecord {
  readonly id: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly rootAgentId?: string;
  readonly allowedAgentIds?: readonly string[];
  readonly agentRules?: JsonObject;
  readonly agentGraphHash?: string;
  readonly environmentRef: string;
  readonly allowedTools: readonly ToolBoundaryRule[];
  readonly askTools: readonly ToolBoundaryRule[];
  readonly deniedTools: readonly ToolBoundaryRule[];
  readonly confirmationRules: readonly ConfirmationRule[];
  readonly providerRules?: ProviderPermissionRules;
  readonly modelRules?: ModelPermissionRules;
  readonly sandboxRules: readonly SandboxRule[];
  readonly auditRequirements: readonly string[];
  readonly dataBoundaryRules: readonly JsonObject[];
  readonly rateLimitRules: readonly JsonObject[];
  readonly idempotencyRules: readonly JsonObject[];
  readonly policyHash: string;
  readonly toolSchemaHash: string;
  readonly packageHash: string;
  readonly boundaryHash: string;
  readonly portableVerification?: {
    readonly mode: "none" | "signed" | "remote_verify";
    readonly verifierKeyId?: string;
    readonly signature?: string;
  };
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly compiledBy: "control_plane";
  readonly status: "active" | "expired" | "revoked";
}

export const runPermissionBoundaryInvariants = [
  "RunPermissionBoundary is the only formal per-run execution boundary",
  "RunPermissionBoundary is not a user credential, product service credential, model key, or Tool Proxy bypass ticket",
  "Runtime Adapter cannot mutate RunPermissionBoundary",
  "Tool Proxy validates RunPermissionBoundary on every tool call"
] as const;

export interface SessionPermissionState {
  readonly sessionId: string;
  readonly packageId: string;
  readonly packageVersion: string;
  readonly productId: string;
  readonly defaultDecision: PermissionBoundaryDecision;
  readonly activeRunPermissionBoundaryIds: readonly string[];
}
