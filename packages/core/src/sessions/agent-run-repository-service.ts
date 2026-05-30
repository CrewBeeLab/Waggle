import { createHash, randomUUID } from "node:crypto";
import type { AgentPackageManifest, AgentRunRecord, JsonObject, PackageRef, RunPermissionBoundary, RunTraceEvent } from "@crewbeelab/waggle-sdk";
import { compileRunPermissionBoundary } from "../permissions/run-permission-boundary.js";
import type { AuditRecord, RunPermissionBoundaryStorageRecord, WaggleRepositories } from "../storage/repositories.js";
import { AgentPackageNotFoundError, AgentPackageVersionMismatchError, AgentSessionNotFoundError, ProductIntegrationDisabledError } from "./agent-run-errors.js";

export interface CreateAgentRunInput {
  readonly id?: string;
  readonly sessionId: string;
  readonly productId?: string;
  readonly workspaceId?: string;
  readonly actorUserId?: string;
  readonly packageRef?: PackageRef;
  readonly inputRef?: string;
  readonly workerId?: string;
}

export class AgentRunRepositoryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "productIntegrations" | "agentSessions" | "agentRuns" | "agentPackages" | "runPermissionBoundaries" | "traceEvents" | "auditRecords">, private readonly now: () => string = () => new Date().toISOString()) {}

  async create(input: CreateAgentRunInput): Promise<AgentRunRecord> {
    const session = await this.repositories.agentSessions.get(input.sessionId);
    if (session === undefined) {
      throw new AgentSessionNotFoundError(input.sessionId);
    }

    const runId = input.id ?? `run_${randomUUID()}`;
    const packageRef = input.packageRef ?? session.packageRef;
    const manifest = await this.loadPackageManifest(packageRef);
    const timestamp = this.now();
    const productId = input.productId ?? session.productId;
    await this.assertProductIntegrationCanCreateRun(productId);
    const workspaceId = input.workspaceId ?? session.workspaceId;
    const actorUserId = input.actorUserId ?? session.actorUserId;
    const boundary = compileRunPermissionBoundary({
      runId,
      sessionId: session.id,
      packageId: packageRef.id,
      productId,
      workspaceId,
      actorUserId,
      manifest,
      packageVersion: packageRef.version,
      environmentRef: session.environmentId,
      askTools: askToolsForManifest(manifest),
      confirmationRules: confirmationRulesForManifest(manifest),
      policyHash: stableHash(manifest.policy),
      compiledAt: timestamp
    });
    const record: AgentRunRecord = {
      id: runId,
      sessionId: session.id,
      productId,
      workspaceId,
      actorUserId,
      packageRef,
      status: "permission_boundary_compiled",
      inputRef: input.inputRef ?? `input_ref_${runId}`,
      runPermissionBoundaryId: boundary.boundaryId,
      createdAt: timestamp,
      ...(input.workerId === undefined ? {} : { workerId: input.workerId })
    };

    await this.repositories.runPermissionBoundaries.create(toRunPermissionBoundaryStorageRecord({ boundary, manifest }));
    await this.repositories.agentRuns.create(record);
    await this.persistRunCreationEvidence({ record, manifest, policyHash: boundary.policyHash, timestamp });
    return record;
  }

  async get(runId: string): Promise<AgentRunRecord | undefined> {
    return this.repositories.agentRuns.get(runId);
  }

  private async loadPackageManifest(packageRef: PackageRef): Promise<AgentPackageManifest> {
    const manifest = await this.repositories.agentPackages.get(packageRef.id);
    if (manifest === undefined) {
      throw new AgentPackageNotFoundError(packageRef.id);
    }
    if (manifest.version !== packageRef.version) {
      throw new AgentPackageVersionMismatchError(packageRef, manifest.version);
    }
    return manifest;
  }

  private async assertProductIntegrationCanCreateRun(productId: string): Promise<void> {
    const integration = await this.repositories.productIntegrations.get(productId);
    if (integration?.status === "disabled") {
      throw new ProductIntegrationDisabledError(productId);
    }
  }

  private async persistRunCreationEvidence({ record, manifest, policyHash, timestamp }: PersistRunCreationEvidenceInput): Promise<void> {
    const events = createRunCreationTraceEvents({ record, manifest, policyHash, timestamp });
    for (const event of events) {
      await this.repositories.traceEvents.create(event);
    }
    await this.repositories.auditRecords.create(createRunCreationAuditRecord({ record, manifest, policyHash, timestamp }));
  }
}

interface PersistRunCreationEvidenceInput {
  readonly record: AgentRunRecord;
  readonly manifest: AgentPackageManifest;
  readonly policyHash: string;
  readonly timestamp: string;
}

interface RunCreationEvidenceInput extends PersistRunCreationEvidenceInput {}

function createRunCreationTraceEvents({ record, manifest, policyHash, timestamp }: RunCreationEvidenceInput): readonly RunTraceEvent[] {
  const basePayload: JsonObject = {
    sessionId: record.sessionId,
    productId: record.productId,
    workspaceId: record.workspaceId,
    actorUserId: record.actorUserId,
    packageId: record.packageRef.id,
    packageVersion: record.packageRef.version
  };

  return [
    createRunTraceEvent(record.id, 1, "run.created", "system", timestamp, {
      ...basePayload,
      inputRef: record.inputRef
    }),
    createRunTraceEvent(record.id, 2, "run.session_resolved", "system", timestamp, {
      ...basePayload,
      environmentType: manifest.environment?.type ?? manifest.environment?.environmentType ?? "product_api"
    }),
    createRunTraceEvent(record.id, 3, "run.package_loaded", "runtime", timestamp, {
      ...basePayload,
      packageDisplayName: manifest.displayName,
      runtimeAdapter: manifest.runtime.adapter ?? manifest.runtime.preferredAdapter
    }),
    createRunTraceEvent(record.id, 4, "run.permission_boundary_compiled", "permission_guard", timestamp, {
      ...basePayload,
      runPermissionBoundaryId: record.runPermissionBoundaryId ?? "",
      policyHash
    })
  ];
}

function createRunTraceEvent(runId: string, sequence: number, type: string, actor: RunTraceEvent["actor"], timestamp: string, payload: JsonObject): RunTraceEvent {
  return {
    id: `trace_${runId}_${sequence.toString().padStart(4, "0")}`,
    runId,
    type,
    sequence,
    timestamp,
    actor,
    payload,
    redactionLevel: "partial"
  };
}

function createRunCreationAuditRecord({ record, manifest, policyHash, timestamp }: RunCreationEvidenceInput): AuditRecord {
  return {
    id: `audit_${record.id}_permission_boundary_compiled`,
    runId: record.id,
    actor: "control_plane",
    action: "run_permission_boundary.compiled",
    subject: {
      runId: record.id,
      sessionId: record.sessionId,
      boundaryId: record.runPermissionBoundaryId ?? ""
    },
    details: {
      packageId: record.packageRef.id,
      packageVersion: record.packageRef.version,
      allowedToolCount: manifest.tools?.length ?? 0,
      policyHash,
      productBusinessObjectsStored: false
    },
    createdAt: timestamp
  };
}

function askToolsForManifest(manifest: AgentPackageManifest): readonly string[] {
  return manifest.tools?.filter((tool) => tool.decision === "ask").map((tool) => tool.name) ?? [];
}

function confirmationRulesForManifest(manifest: AgentPackageManifest) {
  return manifest.policy.rules
    ?.filter((rule) => rule.requiresHumanConfirmation === true)
    .flatMap((rule) => rule.match.tool === undefined ? [] : [{ tool: rule.match.tool, target: "user" as const, reason: rule.reason }]) ?? [];
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

interface RunPermissionBoundaryStorageRecordInput {
  readonly boundary: Readonly<RunPermissionBoundary>;
  readonly manifest: AgentPackageManifest;
}

function toRunPermissionBoundaryStorageRecord({ boundary, manifest }: RunPermissionBoundaryStorageRecordInput): RunPermissionBoundaryStorageRecord {
  const toolSchemaHash = stableHash(manifest.toolManifest ?? manifest.tools);
  const packageHash = stableHash(manifest);
  return {
    kind: "RunPermissionBoundaryStorageRecord",
    boundaryId: boundary.boundaryId,
    runId: boundary.runId,
    sessionId: boundary.sessionId,
    packageId: boundary.packageId,
    productId: boundary.productId,
    workspaceId: boundary.workspaceId,
    actorUserId: boundary.actorUserId,
    packageVersion: boundary.packageVersion,
    environmentRef: boundary.environmentRef,
    allowedTools: boundary.allowedTools,
    deniedTools: boundary.deniedTools,
    askTools: boundary.askTools,
    confirmationRules: boundary.confirmationRules.map((rule) => ({ ...rule })),
    sandboxRules: boundary.sandboxRules.map((rule) => ({ ...rule })),
    auditRequired: boundary.auditRequired,
    policyHash: boundary.policyHash,
    toolSchemaHash,
    packageHash,
    boundaryHash: stableHash({ boundaryId: boundary.boundaryId, policyHash: boundary.policyHash, toolSchemaHash, packageHash }),
    verification: {
      mode: boundary.signature === undefined ? "none" : "signed",
      issuer: boundary.issuer ?? "control_plane",
      audience: boundary.audience ?? "tool_proxy"
    },
    status: "active",
    compiledAt: boundary.compiledAt,
    expiresAt: boundary.expiresAt
  };
}
