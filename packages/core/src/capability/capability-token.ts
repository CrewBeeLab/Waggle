import { randomUUID } from "node:crypto";
import type { AgentPackageManifest, CapabilityToken } from "@crewbeelab/beeloop-sdk";
import { allowedToolsForMode } from "../registry/package-registry.js";

export interface CapabilityTokenIssuanceRequest {
  runId: string;
  agentId: string;
  mode: string;
  productId?: string;
  workspaceId: string;
  actorUserId: string;
  manifest: AgentPackageManifest;
  packageVersion?: string;
  ttlSeconds?: number;
  issuedAt?: Date | string;
}

export type IssueCapabilityTokenInput = CapabilityTokenIssuanceRequest;

export function issueCapabilityToken({
  runId,
  agentId,
  mode,
  productId = manifest.productId,
  workspaceId,
  actorUserId,
  manifest,
  packageVersion = manifest.version,
  ttlSeconds = 900,
  issuedAt = new Date()
}: CapabilityTokenIssuanceRequest): Readonly<CapabilityToken> {
  if (manifest.id !== agentId) {
    throw new Error(`Cannot issue capability token for ${agentId}: package manifest mismatch`);
  }

  const allowedTools = allowedToolsForMode(manifest, mode);
  if (allowedTools.length === 0) {
    throw new Error(`Cannot issue capability token: unknown or empty mode ${mode}`);
  }

  const issuedAtDate = new Date(issuedAt);
  const expiresAt = new Date(issuedAtDate.getTime() + ttlSeconds * 1000);

  return Object.freeze({
    kind: "CapabilityToken",
    tokenId: `cap_${randomUUID()}`,
    runId,
    agentId,
    mode,
    productId,
    workspaceId,
    actorUserId,
    packageVersion,
    allowedTools,
    deniedTools: [...manifest.policy.deniedTools],
    issuedAt: issuedAtDate.toISOString(),
    expiresAt: expiresAt.toISOString(),
    nonce: `nonce_${randomUUID()}`
  });
}

export function isCapabilityTokenExpired(capabilityToken: Pick<CapabilityToken, "expiresAt">, now: Date | string = new Date()): boolean {
  return new Date(capabilityToken.expiresAt).getTime() <= new Date(now).getTime();
}
