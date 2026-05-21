import type { SandboxRule } from "./sandbox-profile.js";

export type CapabilityDecision = "allow" | "ask" | "deny";

export interface ConfirmationRule {
  readonly tool?: string;
  readonly effect?: string;
  readonly target: "user" | "admin" | "product_backend";
  readonly reason: string;
}

export interface CapabilityToken {
  kind: "CapabilityToken";
  tokenId: string;
  runId: string;
  sessionId: string;
  packageId: string;
  productId: string;
  workspaceId: string;
  actorUserId: string;
  packageVersion: string;
  environmentRef: string;
  allowedTools: string[];
  deniedTools: string[];
  askTools: string[];
  confirmationRules: ConfirmationRule[];
  sandboxRules: SandboxRule[];
  auditRequired: boolean;
  policyHash: string;
  issuedAt: string;
  expiresAt: string;
  nonce: string;
  issuer?: string;
  audience?: string;
  signature?: string;
}

export interface SessionCapabilityState {
  readonly sessionId: string;
  readonly packageId: string;
  readonly packageVersion: string;
  readonly productId: string;
  readonly defaultDecision: CapabilityDecision;
  readonly activeCapabilityTokenIds: readonly string[];
}
