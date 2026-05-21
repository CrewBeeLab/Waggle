import { randomUUID } from "node:crypto";
import type { AgentPackageManifest, CapabilityToken, ConfirmationRule, SandboxRule } from "@crewbeelab/beeloop-sdk";
import { allowedToolsForPackage } from "../registry/package-registry.js";

export interface CapabilityTokenIssuanceRequest {
  runId: string;
  sessionId: string;
  packageId: string;
  productId?: string;
  workspaceId: string;
  actorUserId: string;
  manifest: AgentPackageManifest;
  packageVersion?: string;
  environmentRef?: string;
  askTools?: string[];
  confirmationRules?: ConfirmationRule[];
  sandboxRules?: SandboxRule[];
  auditRequired?: boolean;
  policyHash?: string;
  issuer?: string;
  audience?: string;
  signature?: string;
  ttlSeconds?: number;
  issuedAt?: Date | string;
}

export type IssueCapabilityTokenInput = CapabilityTokenIssuanceRequest;

export function issueCapabilityToken({
  runId,
  sessionId,
  packageId,
  productId,
  workspaceId,
  actorUserId,
  manifest,
  packageVersion = manifest.version,
  environmentRef = `env_${sessionId}`,
  askTools = [],
  confirmationRules = [],
  sandboxRules = [],
  auditRequired = true,
  policyHash = `policy_${manifest.packageId ?? manifest.id}_${packageVersion}`,
  issuer,
  audience,
  signature,
  ttlSeconds = 900,
  issuedAt = new Date()
}: CapabilityTokenIssuanceRequest): Readonly<CapabilityToken> {
  if ((manifest.packageId ?? manifest.id) !== packageId) {
    throw new Error(`Cannot issue capability token for ${packageId}: package manifest mismatch`);
  }

  const allowedTools = allowedToolsForPackage(manifest);
  if (allowedTools.length === 0) {
    throw new Error(`Cannot issue capability token: package ${packageId} has no allowed tools`);
  }

  const issuedAtDate = new Date(issuedAt);
  const expiresAt = new Date(issuedAtDate.getTime() + ttlSeconds * 1000);

  return Object.freeze({
    kind: "CapabilityToken",
    tokenId: `cap_${randomUUID()}`,
    runId,
    packageId,
    sessionId,
    productId: productId ?? manifest.productId,
    workspaceId,
    actorUserId,
    packageVersion,
    environmentRef,
    allowedTools,
    deniedTools: [...manifest.policy.deniedTools],
    askTools,
    confirmationRules,
    sandboxRules,
    auditRequired,
    policyHash,
    issuedAt: issuedAtDate.toISOString(),
    expiresAt: expiresAt.toISOString(),
    nonce: `nonce_${randomUUID()}`,
    ...(issuer === undefined ? {} : { issuer }),
    ...(audience === undefined ? {} : { audience }),
    ...(signature === undefined ? {} : { signature })
  });
}

export const capabilityTokenSources = [
  "BeeLoop global safety policy",
  "ProductIntegration policy",
  "AgentPackage permissions",
  "ToolRegistry risk/effect metadata",
  "User and workspace permission",
  "Session state",
  "ExecutionEnvironment capability",
  "SandboxProfile",
  "RunRequest context",
  "Confirmation policy"
] as const;

export const capabilityTokenPlan = {
  unit: "CapabilityToken",
  requiredForEveryRun: true,
  issuedBy: "CapabilityTokenIssuer",
  productCredentialsVisibleToRunner: false,
  implementationStatus: "contract_skeleton"
} as const;

export function isCapabilityTokenExpired(capabilityToken: Pick<CapabilityToken, "expiresAt">, now: Date | string = new Date()): boolean {
  return new Date(capabilityToken.expiresAt).getTime() <= new Date(now).getTime();
}
