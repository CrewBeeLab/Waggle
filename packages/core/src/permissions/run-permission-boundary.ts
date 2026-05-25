import { randomUUID } from "node:crypto";
import type { AgentPackageManifest, ConfirmationRule, RunPermissionBoundary, SandboxRule } from "@crewbeelab/beeloop-sdk";
import { allowedToolsForPackage } from "../registry/package-registry.js";

export interface RunPermissionBoundaryCompileRequest {
  readonly runId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly productId?: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly manifest: AgentPackageManifest;
  readonly packageVersion?: string;
  readonly environmentRef?: string;
  readonly askTools?: readonly string[];
  readonly confirmationRules?: readonly ConfirmationRule[];
  readonly sandboxRules?: readonly SandboxRule[];
  readonly auditRequired?: boolean;
  readonly policyHash?: string;
  readonly ttlSeconds?: number;
  readonly compiledAt?: Date | string;
  readonly issuer?: string;
  readonly audience?: string;
  readonly signature?: string;
}

export type CompileRunPermissionBoundaryInput = RunPermissionBoundaryCompileRequest;

export function compileRunPermissionBoundary({
  runId,
  sessionId,
  packageId,
  productId,
  workspaceId,
  actorUserId,
  manifest,
  packageVersion = manifest.version,
  environmentRef = "product_api",
  askTools = [],
  confirmationRules = [],
  sandboxRules = [],
  auditRequired = true,
  policyHash = "policy_hash_pending",
  ttlSeconds = 900,
  compiledAt = new Date(),
  issuer,
  audience,
  signature
}: RunPermissionBoundaryCompileRequest): Readonly<RunPermissionBoundary> {
  if ((manifest.packageId ?? manifest.id) !== packageId) {
    throw new Error(`Cannot compile RunPermissionBoundary for ${packageId}: package manifest mismatch`);
  }

  const allowedTools = allowedToolsForPackage(manifest);
  if (allowedTools.length === 0) {
    throw new Error(`Cannot compile RunPermissionBoundary: package ${packageId} has no allowed tools`);
  }

  const compiledAtDate = new Date(compiledAt);
  const expiresAt = new Date(compiledAtDate.getTime() + ttlSeconds * 1000);

  return Object.freeze({
    kind: "RunPermissionBoundary",
    boundaryId: `rpb_${randomUUID()}`,
    runId,
    sessionId,
    packageId,
    productId: productId ?? manifest.productId,
    workspaceId,
    actorUserId,
    packageVersion,
    environmentRef,
    allowedTools,
    deniedTools: [...manifest.policy.deniedTools],
    askTools: [...askTools],
    confirmationRules: [...confirmationRules],
    sandboxRules: [...sandboxRules],
    auditRequired,
    policyHash,
    compiledAt: compiledAtDate.toISOString(),
    expiresAt: expiresAt.toISOString(),
    ...(issuer === undefined ? {} : { issuer }),
    ...(audience === undefined ? {} : { audience }),
    ...(signature === undefined ? {} : { signature })
  });
}

export const runPermissionBoundarySources = [
  "BeeLoop global safety policy",
  "ProductIntegration policy",
  "AgentPackage permissions",
  "ToolRegistry risk/effect metadata",
  "User and workspace permission",
  "AgentSession state",
  "ExecutionEnvironment capability",
  "SandboxProfile",
  "RunRequest context",
  "Confirmation policy"
] as const;

export const runPermissionBoundaryPlan = {
  unit: "RunPermissionBoundary",
  requiredForEveryRun: true,
  compiledBy: "RunPermissionBoundaryCompiler",
  validatesToolCalls: true,
  productCredentialsVisibleToRunner: false,
  implementationStatus: "contract_skeleton"
} as const;

export function isRunPermissionBoundaryExpired(runPermissionBoundary: Pick<RunPermissionBoundary, "expiresAt">, now: Date | string = new Date()): boolean {
  return new Date(runPermissionBoundary.expiresAt).getTime() <= new Date(now).getTime();
}
