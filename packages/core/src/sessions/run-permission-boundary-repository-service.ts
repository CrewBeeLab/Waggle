import type { ModelPermissionRules, ProviderPermissionRules, RunPermissionBoundary } from "@crewbeelab/waggle-protocol";
import type { RunPermissionBoundaryStorageRecord, WaggleRepositories } from "../storage/repositories.js";

export class RunPermissionBoundaryRepositoryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "runPermissionBoundaries">) {}

  async get(boundaryId: string): Promise<RunPermissionBoundary | undefined> {
    const record = await this.repositories.runPermissionBoundaries.get(boundaryId);
    return record === undefined ? undefined : storageRecordToRunPermissionBoundary(record);
  }

  async getForRun(runId: string): Promise<RunPermissionBoundary | undefined> {
    const boundaries = await this.repositories.runPermissionBoundaries.list();
    const record = boundaries.find((boundary) => boundary.runId === runId);
    return record === undefined ? undefined : storageRecordToRunPermissionBoundary(record);
  }
}

export function storageRecordToRunPermissionBoundary(record: RunPermissionBoundaryStorageRecord): RunPermissionBoundary {
  return {
    kind: "RunPermissionBoundary",
    boundaryId: record.boundaryId,
    runId: record.runId,
    sessionId: record.sessionId,
    packageId: record.packageId,
    productId: record.productId,
    workspaceId: record.workspaceId,
    actorUserId: record.actorUserId,
    packageVersion: record.packageVersion,
    environmentRef: record.environmentRef,
    allowedTools: record.allowedTools,
    deniedTools: record.deniedTools,
    askTools: record.askTools,
    confirmationRules: record.confirmationRules.map((rule) => ({
      ...(typeof rule.tool === "string" ? { tool: rule.tool } : {}),
      ...(typeof rule.effect === "string" ? { effect: rule.effect } : {}),
      target: rule.target === "admin" || rule.target === "product_backend" ? rule.target : "user",
      reason: typeof rule.reason === "string" ? rule.reason : "stored confirmation rule"
    })),
    ...(isProviderPermissionRules(record.providerRules) ? { providerRules: record.providerRules } : {}),
    ...(isModelPermissionRules(record.modelRules) ? { modelRules: record.modelRules } : {}),
    sandboxRules: record.sandboxRules.map((rule) => ({
      scope: isSandboxScope(rule.scope) ? rule.scope : "run",
      profileRef: typeof rule.profileRef === "string" ? rule.profileRef : "stored-sandbox-profile",
      reason: typeof rule.reason === "string" ? rule.reason : "stored sandbox rule"
    })),
    auditRequired: record.auditRequired,
    policyHash: record.policyHash,
    compiledAt: record.compiledAt,
    expiresAt: record.expiresAt
  };
}

function isSandboxScope(value: unknown): value is "none" | "tool" | "run" | "session" | "workspace" | "environment" {
  return value === "none" || value === "tool" || value === "run" || value === "session" || value === "workspace" || value === "environment";
}

function isProviderPermissionRules(value: unknown): value is ProviderPermissionRules {
  if (!isRecord(value)) return false;
  return typeof value.runProviderSurfaceId === "string" && Array.isArray(value.allowedTools) && Array.isArray(value.deniedTools) && Array.isArray(value.confirmationRequiredTools) && Array.isArray(value.allowedContexts) && Array.isArray(value.allowedCallbacks) && isRecord(value.confirmationOwnerByTool);
}

function isModelPermissionRules(value: unknown): value is ModelPermissionRules {
  if (!isRecord(value)) return false;
  return typeof value.runModelSurfaceId === "string" && Array.isArray(value.allowedProviderIds) && Array.isArray(value.allowedModelIds) && typeof value.credentialSource === "string" && value.rawCredentialVisibleToRuntime === false;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
