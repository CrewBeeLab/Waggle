import { randomUUID } from "node:crypto";
import type { AgentRunRecord, AgentSessionRecord, PackageRef } from "@crewbeelab/beeloop-sdk";
import type { BeeLoopMvpRepositories } from "../storage/repositories.js";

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
  readonly permissionBoundaryId?: string;
  readonly workerId?: string;
}

export class AgentSessionNotFoundError extends Error {
  constructor(readonly sessionId: string) {
    super(`AgentSession not found: ${sessionId}`);
    this.name = "AgentSessionNotFoundError";
  }
}

export class AgentSessionRepositoryService {
  constructor(private readonly repositories: Pick<BeeLoopMvpRepositories, "agentSessions">, private readonly now: () => string = () => new Date().toISOString()) {}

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
  constructor(private readonly repositories: Pick<BeeLoopMvpRepositories, "agentSessions" | "agentRuns">, private readonly now: () => string = () => new Date().toISOString()) {}

  async create(input: CreateAgentRunInput): Promise<AgentRunRecord> {
    const session = await this.repositories.agentSessions.get(input.sessionId);
    if (session === undefined) {
      throw new AgentSessionNotFoundError(input.sessionId);
    }

    const runId = input.id ?? `run_${randomUUID()}`;
    const record: AgentRunRecord = {
      id: runId,
      sessionId: session.id,
      productId: input.productId ?? session.productId,
      workspaceId: input.workspaceId ?? session.workspaceId,
      actorUserId: input.actorUserId ?? session.actorUserId,
      packageRef: input.packageRef ?? session.packageRef,
      status: "created",
      inputRef: input.inputRef ?? `input_ref_${runId}`,
      createdAt: this.now(),
      ...(input.permissionBoundaryId === undefined ? {} : { permissionBoundaryId: input.permissionBoundaryId }),
      ...(input.workerId === undefined ? {} : { workerId: input.workerId })
    };

    await this.repositories.agentRuns.create(record);
    return record;
  }

  async get(runId: string): Promise<AgentRunRecord | undefined> {
    return this.repositories.agentRuns.get(runId);
  }
}

export interface SessionRunRepositoryServices {
  readonly sessions: AgentSessionRepositoryService;
  readonly runs: AgentRunRepositoryService;
}

export function createSessionRunRepositoryServices(repositories: Pick<BeeLoopMvpRepositories, "agentSessions" | "agentRuns">): SessionRunRepositoryServices {
  return {
    sessions: new AgentSessionRepositoryService(repositories),
    runs: new AgentRunRepositoryService(repositories)
  };
}
