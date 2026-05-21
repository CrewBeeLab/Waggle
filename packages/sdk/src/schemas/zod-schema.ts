import { z } from "zod";

export const runRequestZodSchema = z.object({
  productId: z.string(),
  sessionId: z.string(),
  productSessionId: z.string().optional(),
  workspaceId: z.string(),
  actorUserId: z.string(),
  input: z.record(z.string(), z.unknown()),
  context: z.record(z.string(), z.unknown()).optional(),
  contextPatch: z.record(z.string(), z.unknown()).optional(),
  packageRef: z.object({ id: z.string(), version: z.string() }),
  callbackUrl: z.string().optional(),
  callback: z.object({ url: z.string(), auth: z.enum(["hmac", "none"]) }).optional(),
  idempotencyKey: z.string().optional()
});

export const capabilityTokenZodSchema = z.object({
  kind: z.literal("CapabilityToken"),
  tokenId: z.string(),
  runId: z.string(),
  sessionId: z.string(),
  packageId: z.string(),
  productId: z.string(),
  workspaceId: z.string(),
  actorUserId: z.string(),
  packageVersion: z.string(),
  environmentRef: z.string(),
  allowedTools: z.array(z.string()),
  deniedTools: z.array(z.string()),
  askTools: z.array(z.string()),
  confirmationRules: z.array(z.record(z.string(), z.unknown())),
  sandboxRules: z.array(z.record(z.string(), z.unknown())),
  auditRequired: z.boolean(),
  policyHash: z.string(),
  issuedAt: z.string(),
  expiresAt: z.string(),
  nonce: z.string(),
  issuer: z.string().optional(),
  audience: z.string().optional(),
  signature: z.string().optional()
});

export const releaseRequestZodSchema = z.object({
  packageId: z.string(),
  version: z.string(),
  evidence: z.record(z.string(), z.unknown()),
  approvedBy: z.string()
});

export const productBoundaryManifestZodSchema = z.object({
  productId: z.string(),
  displayName: z.string(),
  version: z.string(),
  callback: z.object({
    url: z.string(),
    auth: z.enum(["hmac", "mTLS", "none"]),
    retryPolicy: z.object({
      maxAttempts: z.number().int().nonnegative(),
      backoffMs: z.number().int().nonnegative()
    })
  }),
  toolProvider: z.object({
    baseUrl: z.string(),
    auth: z.enum(["hmac", "mTLS", "service_token"]),
    allowedToolNamespaces: z.array(z.string())
  }),
  businessEffects: z.object({
    owner: z.literal("product_backend"),
    directWriteByAgentAllowed: z.literal(false),
    confirmationBridgeRequiredFor: z.array(z.string())
  }),
  dataBoundary: z.object({
    beeLoopMayStoreBusinessObjects: z.literal(false),
    beeLoopMayStoreSummaries: z.boolean(),
    beeLoopMayStoreTracePayloads: z.enum(["none", "redacted", "summary"])
  })
});

export const productIntegrationManifestZodSchema = z.object({
  schemaVersion: z.literal("beeloop.product-integration.v0.5"),
  productId: z.string(),
  displayName: z.string(),
  version: z.string(),
  toolProvider: z.object({
    baseUrl: z.string(),
    auth: z.enum(["hmac", "mTLS", "service_token", "none"]),
    allowedToolNamespaces: z.array(z.string()),
    timeoutMs: z.number().int().nonnegative(),
    retryPolicy: z.object({ maxAttempts: z.number().int().nonnegative(), backoffMs: z.number().int().nonnegative() })
  }),
  callback: z.object({ protocol: z.enum(["webhook", "sse", "none"]), url: z.string().optional(), auth: z.enum(["hmac", "mTLS", "none"]) }),
  contextProvider: z.object({ acceptedContextKeys: z.array(z.string()), maxContextBytes: z.number().int().nonnegative(), redactionPolicy: z.string() }),
  confirmationBridge: z.object({ type: z.enum(["product_owned", "beeloop_dev_only", "none"]), requiredForEffects: z.array(z.string()) }),
  dataBoundary: z.object({ beeLoopMayStoreBusinessObjects: z.literal(false), beeLoopMayStoreSummaries: z.boolean(), beeLoopMayStoreTracePayloads: z.enum(["none", "redacted", "summary"]) })
});

export const zodRuntimeSchemaPlan = {
  runtime: "zod",
  schemas: ["RunRequest", "CapabilityToken", "ProductBoundaryManifest", "ProductIntegrationManifest", "ReleaseRequest"],
  externalInputsMustValidateBeforeCoreLogic: true,
  implementationStatus: "contract_skeleton"
} as const;
