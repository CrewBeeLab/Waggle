import { z } from "zod";

export const runRequestZodSchema = z.object({
  agentId: z.string(),
  mode: z.string(),
  productId: z.string().optional(),
  sessionId: z.string(),
  productSessionId: z.string().optional(),
  workspaceId: z.string(),
  actorUserId: z.string(),
  input: z.record(z.string(), z.unknown()),
  context: z.record(z.string(), z.unknown()),
  packageRef: z.object({ id: z.string(), version: z.string() }),
  callbackUrl: z.string(),
  callback: z.object({ url: z.string(), auth: z.enum(["hmac", "none"]) }).optional()
});

export const capabilityTokenZodSchema = z.object({
  kind: z.literal("CapabilityToken"),
  tokenId: z.string(),
  runId: z.string(),
  agentId: z.string(),
  mode: z.string(),
  workspaceId: z.string(),
  actorUserId: z.string(),
  packageVersion: z.string(),
  allowedTools: z.array(z.string()),
  deniedTools: z.array(z.string()),
  issuedAt: z.string(),
  expiresAt: z.string(),
  nonce: z.string()
});

export const releaseRequestZodSchema = z.object({
  packageId: z.string(),
  version: z.string(),
  evidence: z.record(z.string(), z.unknown()),
  approvedBy: z.string()
});

export const zodRuntimeSchemaPlan = {
  runtime: "zod",
  schemas: ["RunRequest", "CapabilityToken", "ReleaseRequest"],
  externalInputsMustValidateBeforeCoreLogic: true,
  implementationStatus: "contract_skeleton"
} as const;
