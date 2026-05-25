import { createHash, randomUUID } from "node:crypto";
import type { AgentPackageManifest, AgentRunRecord, AgentSessionRecord, PackageRef, RunPermissionBoundary } from "@crewbeelab/beeloop-sdk";
import { compileRunPermissionBoundary } from "../permissions/run-permission-boundary.js";
import type { BeeLoopRepositories } from "../storage/repositories.js";

export interface CreateAgentSessionInput {
  readonly id?: string;
  readonly productId: string;
  readonly productSessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly environmentId?: string;
}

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

export class AgentSessionNotFoundError extends Error {
  constructor(readonly sessionId: string) {
    super(`AgentSession not found: ${sessionId}`);
    this.name = "AgentSessionNotFoundError";
  }
}

export class AgentPackageNotFoundError extends Error {
  constructor(readonly packageId: string) {
    super(`AgentPackage not found: ${packageId}`);
    this.name = "AgentPackageNotFoundError";
  }
}

export class AgentPackageVersionMismatchError extends Error {
  constructor(readonly packageRef: PackageRef, readonly manifestVersion: string) {
    super(`AgentPackage version mismatch: ${packageRef.id}@${packageRef.version} does not match manifest version ${manifestVersion}`);
    this.name = "AgentPackageVersionMismatchError";
  }
}

export class AgentSessionRepositoryService {
  constructor(private readonly repositories: Pick<BeeLoopRepositories, "agentSessions">, private readonly now: () => string = () => new Date().toISOString()) {}

  async create(input: CreateAgentSessionInput): Promise<AgentSessionRecord> {
    const sessionId = input.id ?? `session_${randomUUID()}`;
    const timestamp = this.now();
    const record: AgentSessionRecord = {
      id: sessionId,
      productId: input.productId,
      productSessionId: input.productSessionId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      packageRef: input.packageRef,
      status: "active",
      environmentId: input.environmentId ?? `env_${sessionId}`,
      createdAt: timestamp,
      updatedAt: timestamp
    };

    await this.repositories.agentSessions.create(record);
    return record;
  }

  async get(sessionId: string): Promise<AgentSessionRecord | undefined> {
    return this.repositories.agentSessions.get(sessionId);
  }
}

export class AgentRunRepositoryService {
  constructor(private readonly repositories: Pick<BeeLoopRepositories, "agentSessions" | "agentRuns" | "agentPackages" | "runPermissionBoundaries">, private readonly now: () => string = () => new Date().toISOString()) {}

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

    await this.repositories.runPermissionBoundaries.create(boundary);
    await this.repositories.agentRuns.create(record);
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
}

export class RunPermissionBoundaryRepositoryService {
  constructor(private readonly repositories: Pick<BeeLoopRepositories, "runPermissionBoundaries">) {}

  async get(boundaryId: string): Promise<RunPermissionBoundary | undefined> {
    return this.repositories.runPermissionBoundaries.get(boundaryId);
  }

  async getForRun(runId: string): Promise<RunPermissionBoundary | undefined> {
    const boundaries = await this.repositories.runPermissionBoundaries.list();
    return boundaries.find((boundary) => boundary.runId === runId);
  }
}

export interface SessionRunRepositoryServices {
  readonly sessions: AgentSessionRepositoryService;
  readonly runs: AgentRunRepositoryService;
  readonly runPermissionBoundaries: RunPermissionBoundaryRepositoryService;
}

export function createSessionRunRepositoryServices(repositories: Pick<BeeLoopRepositories, "agentSessions" | "agentRuns" | "agentPackages" | "runPermissionBoundaries">): SessionRunRepositoryServices {
  return {
    sessions: new AgentSessionRepositoryService(repositories),
    runs: new AgentRunRepositoryService(repositories),
    runPermissionBoundaries: new RunPermissionBoundaryRepositoryService(repositories)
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
