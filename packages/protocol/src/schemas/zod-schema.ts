import { z } from "zod";

export const runRequestZodSchema = z.object({
  productId: z.string(),
  projectId: z.string().optional(),
  project: z.record(z.string(), z.unknown()).optional(),
  sessionId: z.string(),
  productSessionId: z.string().optional(),
  workspaceId: z.string(),
  actorUserId: z.string(),
  agentPackageId: z.string().optional(),
  input: z.record(z.string(), z.unknown()),
  context: z.record(z.string(), z.unknown()).optional(),
  contextPatch: z.record(z.string(), z.unknown()).optional(),
  model: z.object({
    providerId: z.string(),
    model: z.string(),
    baseUrl: z.string().optional(),
    thinkingLevel: z.enum(["off", "minimal", "low", "medium", "high", "xhigh"]).optional(),
    credentialRef: z.object({
      kind: z.enum(["env", "secret_store", "product_integration"]),
      ref: z.string(),
      productId: z.string().optional()
    }).strict().optional()
  }).strict().optional(),
  callbackUrl: z.string().optional(),
  callback: z.object({ url: z.string(), auth: z.enum(["hmac", "none"]) }).optional(),
  idempotencyKey: z.string().optional()
});

export const createProjectRequestZodSchema = z.object({
  displayName: z.string(),
  kind: z.enum(["coding_project", "managed_project", "document_project", "case_project", "generic_project"]),
  external: z.record(z.string(), z.unknown()).optional(),
  source: z.record(z.string(), z.unknown()).optional(),
  policy: z.record(z.string(), z.unknown()).optional()
});

export const createProjectRunRequestZodSchema = z.object({
  projectId: z.string().optional(),
  project: z.record(z.string(), z.unknown()).optional(),
  agentPackageId: z.string(),
  actorRef: z.string(),
  input: z.record(z.string(), z.unknown()),
  contextRefs: z.array(z.string()).optional(),
  requestedPermissions: z.array(z.record(z.string(), z.unknown())).optional(),
  callback: z.record(z.string(), z.unknown()).optional(),
  external: z.record(z.string(), z.unknown()).optional(),
  idempotencyKey: z.string().optional()
}).refine((input) => input.projectId !== undefined || input.project !== undefined, { message: "projectId or project is required" });

export const runPermissionBoundaryZodSchema = z.object({
  kind: z.literal("RunPermissionBoundary"),
  boundaryId: z.string(),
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
  compiledAt: z.string(),
  expiresAt: z.string(),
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

export const productIntegrationManifestZodSchema = z.object({
  productId: z.string(),
  displayName: z.string(),
  toolProvider: z.object({
    baseUrl: z.string(),
    auth: z.enum(["hmac", "mTLS", "service_token", "none"]),
    allowedToolNamespaces: z.array(z.string()),
    timeoutMs: z.number().int().nonnegative(),
    retryPolicy: z.object({ maxAttempts: z.number().int().nonnegative(), backoffMs: z.number().int().nonnegative() })
  }),
  callback: z.object({ protocol: z.enum(["webhook", "sse", "none"]), url: z.string().optional(), auth: z.enum(["hmac", "mTLS", "none"]) }),
  contextProvider: z.object({ acceptedContextKeys: z.array(z.string()), maxContextBytes: z.number().int().nonnegative(), redactionPolicy: z.string() }),
  confirmationBridge: z.object({ type: z.enum(["product_owned", "waggle_dev_only", "none"]), requiredForEffects: z.array(z.string()) }),
  dataBoundary: z.object({ waggleMayStoreBusinessObjects: z.literal(false), waggleMayStoreSummaries: z.boolean(), waggleMayStoreTracePayloads: z.enum(["none", "redacted", "summary"]) })
});

export const zodRuntimeSchemaPlan = {
  runtime: "zod",
  schemas: ["RunRequest", "CreateProjectRequest", "CreateProjectRunRequest", "RunPermissionBoundary", "ProductIntegrationManifest", "ReleaseRequest"],
  externalInputsMustValidateBeforeCoreLogic: true,
  implementationStatus: "contract_skeleton"
} as const;
