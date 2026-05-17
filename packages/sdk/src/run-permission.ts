import type { PackageRef } from "./session.js";
import type { SandboxRule } from "./sandbox-profile.js";

export type PermissionBoundaryDecision = "allow" | "ask" | "deny";

export interface RunPermissionSnapshot {
  readonly runId: string;
  readonly sessionId: string;
  readonly packageRef: PackageRef;
  readonly productId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly environmentRef: string;
  readonly allowedTools: readonly string[];
  readonly deniedTools: readonly string[];
  readonly askTools: readonly string[];
  readonly confirmationRules: readonly ConfirmationRule[];
  readonly sandboxRules: readonly SandboxRule[];
  readonly policyHash: string;
  readonly createdAt: string;
  readonly expiresAt?: string;
}

export type RunPermissionBoundary = RunPermissionSnapshot;

export interface ConfirmationRule {
  readonly tool?: string;
  readonly effect?: string;
  readonly target: "user" | "admin" | "product_backend";
  readonly reason: string;
}

export interface SessionPermissionState {
  readonly sessionId: string;
  readonly packageRef: PackageRef;
  readonly productId: string;
  readonly defaultDecision: PermissionBoundaryDecision;
  readonly activeBoundaryRefs: readonly string[];
}
