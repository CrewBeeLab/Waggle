import type { SandboxRule } from "./sandbox-profile.js";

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
  readonly environmentRef: string;
  readonly allowedTools: readonly string[];
  readonly deniedTools: readonly string[];
  readonly askTools: readonly string[];
  readonly confirmationRules: readonly ConfirmationRule[];
  readonly sandboxRules: readonly SandboxRule[];
  readonly auditRequired: boolean;
  readonly policyHash: string;
  readonly compiledAt: string;
  readonly expiresAt: string;
  readonly issuer?: string;
  readonly audience?: string;
  readonly signature?: string;
}

export interface SessionPermissionState {
  readonly sessionId: string;
  readonly packageId: string;
  readonly packageVersion: string;
  readonly productId: string;
  readonly defaultDecision: PermissionBoundaryDecision;
  readonly activeRunPermissionBoundaryIds: readonly string[];
}
