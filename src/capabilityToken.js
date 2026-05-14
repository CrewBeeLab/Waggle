import { randomUUID } from "node:crypto";
import { allowedToolsForMode } from "./packageRegistry.js";

export function issueCapabilityToken({
  runId,
  agentId,
  mode,
  workspaceId,
  actorUserId,
  manifest,
  ttlSeconds = 900,
  issuedAt = new Date()
}) {
  if (manifest?.id !== agentId) {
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
    workspaceId,
    actorUserId,
    allowedTools,
    deniedTools: [...manifest.policy.deniedTools],
    issuedAt: issuedAtDate.toISOString(),
    expiresAt: expiresAt.toISOString()
  });
}

export function isCapabilityTokenExpired(capabilityToken, now = new Date()) {
  return new Date(capabilityToken.expiresAt).getTime() <= new Date(now).getTime();
}
