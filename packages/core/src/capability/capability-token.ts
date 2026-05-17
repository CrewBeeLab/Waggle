import { randomUUID } from "node:crypto";
import type { AgentPackageManifest, CapabilityToken } from "@crewbeelab/beeloop-sdk";
import { allowedToolsForPackage } from "../registry/package-registry.js";

export interface CapabilityTokenIssuanceRequest {
  runId: string;
  sessionId?: string;
  packageId: string;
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
  sessionId,
  packageId,
  productId,
  workspaceId,
  actorUserId,
  manifest,
  packageVersion = manifest.version,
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
    ...(sessionId === undefined ? {} : { sessionId }),
    productId: productId ?? manifest.productId,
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
