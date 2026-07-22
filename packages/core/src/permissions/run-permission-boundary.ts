import { randomUUID } from "node:crypto";
import type { AgentPackageManifest, ConfirmationRule, ModelPermissionRules, ProviderPermissionRules, RunPermissionBoundary, SandboxRule } from "@crewbeelab/waggle-protocol";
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
  readonly providerRules?: ProviderPermissionRules;
  readonly modelRules?: ModelPermissionRules;
  readonly sandboxRules?: readonly SandboxRule[];
  readonly rootAgentId?: string;
  readonly allowedAgentIds?: readonly string[];
  readonly agentRules?: RunPermissionBoundary["agentRules"];
  readonly agentGraphHash?: string;
  readonly auditRequired?: boolean;
  readonly policyHash?: string;
  readonly ttlSeconds?: number;
  readonly compiledAt?: Date | string;
  readonly issuer?: string;
  readonly audience?: string;
  readonly signature?: string;
}

export type CompileRunPermissionBoundaryInput = RunPermissionBoundaryCompileRequest;

export const defaultRunPermissionBoundaryTtlSeconds = 900;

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
  providerRules,
  modelRules,
  sandboxRules = [],
  rootAgentId = manifest.defaultAgentId,
  allowedAgentIds = [manifest.defaultAgentId],
  agentRules,
  agentGraphHash = JSON.stringify(manifest.agents).length.toString(16),
  auditRequired = true,
  policyHash = "policy_hash_pending",
  ttlSeconds = defaultRunPermissionBoundaryTtlSeconds,
  compiledAt = new Date(),
  issuer,
  audience,
  signature
}: RunPermissionBoundaryCompileRequest): Readonly<RunPermissionBoundary> {
  if ((manifest.packageId ?? manifest.id) !== packageId) {
    throw new Error(`Cannot compile RunPermissionBoundary for ${packageId}: package manifest mismatch`);
  }

  const packageAllowedTools = allowedToolsForPackage(manifest);
  const allowedTools = providerRules === undefined ? packageAllowedTools : packageAllowedTools.filter((tool) => providerRules.allowedTools.includes(tool) || !isExternalProviderTool(tool, providerRules));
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
    rootAgentId,
    allowedAgentIds: [...allowedAgentIds],
    ...(agentRules === undefined ? {} : { agentRules }),
    agentGraphHash,
    environmentRef,
    allowedTools,
    deniedTools: [...manifest.policy.deniedTools],
    askTools: [...askTools],
    confirmationRules: [...confirmationRules],
    ...(providerRules === undefined ? {} : { providerRules }),
    ...(modelRules === undefined ? {} : { modelRules }),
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

function isExternalProviderTool(toolName: string, providerRules: ProviderPermissionRules): boolean {
  return providerRules.allowedTools.some((providerTool) => providerTool === toolName || toolName.startsWith(providerTool.split(".").slice(0, 1).join(".") + "."));
}

export const runPermissionBoundarySources = [
  "Waggle global safety policy",
  "ProjectPolicy",
  "ProjectCapabilityBinding",
  "ProviderAvailability",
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
  productCredentialsVisibleToRunner: false
} as const;

export function isRunPermissionBoundaryExpired(runPermissionBoundary: Pick<RunPermissionBoundary, "expiresAt">, now: Date | string = new Date()): boolean {
  return new Date(runPermissionBoundary.expiresAt).getTime() <= new Date(now).getTime();
}

export interface ValidateRunPermissionBoundaryInput {
  readonly runPermissionBoundary: RunPermissionBoundary | null;
  readonly runId?: string;
  readonly sessionId?: string;
  readonly packageId?: string;
  readonly productId?: string;
  readonly workspaceId?: string;
  readonly actorUserId?: string;
  readonly toolName?: string;
  readonly now?: Date | string;
}

export interface RunPermissionBoundaryValidationResult {
  readonly valid: boolean;
  readonly reason: "valid" | "missing_or_invalid_run_permission_boundary" | "run_mismatch" | "session_mismatch" | "package_mismatch" | "product_mismatch" | "workspace_mismatch" | "actor_mismatch" | "expired" | "tool_denied" | "tool_not_allowed";
  readonly details: Readonly<Record<string, unknown>>;
}

function isRunPermissionBoundaryValue(value: unknown): value is RunPermissionBoundary {
  return typeof value === "object" && value !== null && (value as { readonly kind?: unknown }).kind === "RunPermissionBoundary";
}

function invalidBoundary(reason: RunPermissionBoundaryValidationResult["reason"], details: Record<string, unknown> = {}): RunPermissionBoundaryValidationResult {
  return Object.freeze({ valid: false, reason, details: Object.freeze({ ...details }) });
}

export function validateRunPermissionBoundary({ runPermissionBoundary, runId, sessionId, packageId, productId, workspaceId, actorUserId, toolName, now = new Date() }: ValidateRunPermissionBoundaryInput): RunPermissionBoundaryValidationResult {
  if (!isRunPermissionBoundaryValue(runPermissionBoundary)) {
    return invalidBoundary("missing_or_invalid_run_permission_boundary");
  }
  if (runId !== undefined && runPermissionBoundary.runId !== runId) {
    return invalidBoundary("run_mismatch", { expected: runId, actual: runPermissionBoundary.runId });
  }
  if (sessionId !== undefined && runPermissionBoundary.sessionId !== sessionId) {
    return invalidBoundary("session_mismatch", { expected: sessionId, actual: runPermissionBoundary.sessionId });
  }
  if (packageId !== undefined && runPermissionBoundary.packageId !== packageId) {
    return invalidBoundary("package_mismatch", { expected: packageId, actual: runPermissionBoundary.packageId });
  }
  if (productId !== undefined && runPermissionBoundary.productId !== productId) {
    return invalidBoundary("product_mismatch", { expected: productId, actual: runPermissionBoundary.productId });
  }
  if (workspaceId !== undefined && runPermissionBoundary.workspaceId !== workspaceId) {
    return invalidBoundary("workspace_mismatch", { expected: workspaceId, actual: runPermissionBoundary.workspaceId });
  }
  if (actorUserId !== undefined && runPermissionBoundary.actorUserId !== actorUserId) {
    return invalidBoundary("actor_mismatch", { expected: actorUserId, actual: runPermissionBoundary.actorUserId });
  }
  if (isRunPermissionBoundaryExpired(runPermissionBoundary, now)) {
    return invalidBoundary("expired", { expiresAt: runPermissionBoundary.expiresAt });
  }
  if (toolName !== undefined) {
    if (runPermissionBoundary.deniedTools.includes(toolName)) {
      return invalidBoundary("tool_denied", { toolName });
    }
    if (!runPermissionBoundary.allowedTools.includes(toolName)) {
      return invalidBoundary("tool_not_allowed", { toolName });
    }
  }
  return Object.freeze({ valid: true, reason: "valid", details: Object.freeze({ runPermissionBoundaryId: runPermissionBoundary.boundaryId }) });
}
