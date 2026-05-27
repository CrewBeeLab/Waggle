import { randomUUID } from "node:crypto";
import type { AgentSessionRecord, PackageRef } from "@crewbeelab/beeloop-sdk";
import type { WaggleRepositories } from "../storage/repositories.js";

export interface CreateAgentSessionInput {
  readonly id?: string;
  readonly productId: string;
  readonly productSessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly environmentId?: string;
}

export class AgentSessionRepositoryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "agentSessions">, private readonly now: () => string = () => new Date().toISOString()) {}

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
