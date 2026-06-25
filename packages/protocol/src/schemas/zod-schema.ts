import { z } from "zod";

export const runRequestZodSchema = z.object({
  projectId: z.string(),
  agentPackageId: z.string().optional(),
  agentPackageVersion: z.string().optional(),
  agentId: z.string().optional(),
  actorRef: z.string(),
  input: z.record(z.string(), z.unknown()),
  contextRefs: z.array(z.string()).optional(),
  requestedPermissions: z.array(z.record(z.string(), z.unknown())).optional(),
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
  modelRequest: z.object({
    providerId: z.string().optional(),
    modelId: z.string().optional(),
    smallModelId: z.string().optional(),
    baseUrl: z.string().optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
    credential: z.discriminatedUnion("type", [
      z.object({ type: z.literal("secret_ref"), secretRef: z.string() }).strict(),
      z.object({ type: z.literal("env_ref"), envKey: z.string() }).strict(),
      z.object({ type: z.literal("inline_api_key"), apiKey: z.string(), persist: z.literal(false), ttlSeconds: z.number().optional() }).strict()
    ]).optional(),
    reason: z.string().optional()
  }).strict().optional(),
  callback: z.object({ onEvent: z.string().optional(), onResult: z.string().optional(), onBusinessEffectProposal: z.string().optional() }).optional(),
  external: z.record(z.string(), z.unknown()).optional(),
  idempotencyKey: z.string().optional()
});

export const createProjectRequestZodSchema = z.object({
  displayName: z.string(),
  externalRef: z.string().optional(),
  external: z.object({ provider: z.string().optional(), tenantRef: z.string().optional(), projectRef: z.string().optional(), externalRef: z.string().optional() }).optional(),
  templateId: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  filesystem: z.object({
    driver: z.enum(["process_local", "managed_workspace", "host_local", "sandbox_virtual"]),
    placement: z.enum(["desktop_local", "docker_managed", "server_managed", "docker_bind_mount"]).optional(),
    rootRef: z.string().optional(),
    displayPath: z.string().optional(),
    containerPath: z.string().optional(),
    accessMode: z.enum(["read_only", "staged_write", "read_write"]).optional(),
    shellMode: z.enum(["deny", "ask", "allow"]).optional()
  }).optional(),
  policy: z.record(z.string(), z.unknown()).optional()
}).strict();

export const createProjectRunRequestZodSchema = z.object({
  projectId: z.string().optional(),
  project: createProjectRequestZodSchema.optional(),
  agentPackageId: z.string().optional(),
  agentPackageVersion: z.string().optional(),
  agentId: z.string().optional(),
  actorRef: z.string(),
  input: z.record(z.string(), z.unknown()),
  contextRefs: z.array(z.string()).optional(),
  requestedPermissions: z.array(z.record(z.string(), z.unknown())).optional(),
  providerRequest: z.record(z.string(), z.unknown()).optional(),
  modelRequest: z.object({
    providerId: z.string().optional(),
    modelId: z.string().optional(),
    smallModelId: z.string().optional(),
    baseUrl: z.string().optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
    credential: z.discriminatedUnion("type", [
      z.object({ type: z.literal("secret_ref"), secretRef: z.string() }).strict(),
      z.object({ type: z.literal("env_ref"), envKey: z.string() }).strict(),
      z.object({ type: z.literal("inline_api_key"), apiKey: z.string(), persist: z.literal(false), ttlSeconds: z.number().optional() }).strict()
    ]).optional(),
    reason: z.string().optional()
  }).strict().optional(),
  callback: z.record(z.string(), z.unknown()).optional(),
  external: z.record(z.string(), z.unknown()).optional(),
  idempotencyKey: z.string().optional()
}).refine((value) => value.projectId !== undefined || value.project !== undefined, { message: "CreateProjectRunRequest requires projectId or project." });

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
  externalInputsMustValidateBeforeCoreLogic: true
} as const;
