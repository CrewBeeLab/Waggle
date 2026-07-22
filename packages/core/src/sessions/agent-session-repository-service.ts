import { randomUUID } from "node:crypto";
import type { AgentSessionRecord, JsonObject, PackageRef } from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "../storage/repositories.js";
import { resolveSessionWorld } from "./session-world-resolver.js";

export interface CreateAgentSessionInput {
  readonly id?: string;
  readonly projectId?: string;
  readonly productId: string;
  readonly productSessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly environmentId?: string;
  readonly metadata?: JsonObject;
}

export interface UpdateAgentSessionInput {
  readonly metadata?: JsonObject;
}

export class AgentSessionRepositoryService {
  constructor(private readonly repositories: Pick<WaggleRepositories, "agentSessions" | "agentRuns" | "runPermissionBoundaries" | "traceEvents" | "toolDefinitions">, private readonly now: () => string = () => new Date().toISOString()) {}

  async create(input: CreateAgentSessionInput): Promise<AgentSessionRecord> {
    const sessionId = input.id ?? `session_${randomUUID()}`;
    const timestamp = this.now();
    const record: AgentSessionRecord = {
      id: sessionId,
      ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
      productId: input.productId,
      productSessionId: input.productSessionId,
      workspaceId: input.workspaceId,
      actorUserId: input.actorUserId,
      packageRef: input.packageRef,
      status: "active",
      environmentId: input.environmentId ?? `env_${sessionId}`,
      createdAt: timestamp,
      updatedAt: timestamp,
      ...(input.metadata === undefined ? {} : { metadata: input.metadata })
    };

    await this.repositories.agentSessions.create(record);
    return record;
  }

  async get(sessionId: string): Promise<AgentSessionRecord | undefined> {
    const session = await this.repositories.agentSessions.get(sessionId);
    return session === undefined ? undefined : normalizeAgentSessionRecord(session);
  }

  async update(sessionId: string, input: UpdateAgentSessionInput): Promise<AgentSessionRecord | undefined> {
    const session = await this.get(sessionId);
    if (session === undefined) {
      return undefined;
    }
    const updated: AgentSessionRecord = {
      ...session,
      ...(input.metadata === undefined ? {} : { metadata: { ...(session.metadata ?? {}), ...input.metadata } }),
      updatedAt: this.now()
    };
    await this.repositories.agentSessions.upsert(updated);
    return updated;
  }

  async archive(sessionId: string): Promise<AgentSessionRecord | undefined> {
    const session = await this.get(sessionId);
    if (session === undefined) {
      return undefined;
    }
    const timestamp = this.now();
    const archivedAt = session.archivedAt ?? session.closedAt ?? timestamp;
    const updated: AgentSessionRecord = { ...session, status: "archived", updatedAt: timestamp, archivedAt };
    await this.repositories.agentSessions.upsert(updated);
    return updated;
  }

  /** @deprecated Use archive(). Retained as a compatibility wrapper for old /close callers. */
  async close(sessionId: string): Promise<AgentSessionRecord | undefined> {
    return this.archive(sessionId);
  }

  async compact(sessionId: string): Promise<AgentSessionRecord | undefined> {
    const session = await this.get(sessionId);
    if (session === undefined) {
      return undefined;
    }
    const runs = await this.listRuns(sessionId);
    const metadata: JsonObject = {
      ...(session.metadata ?? {}),
      sessionSummary: {
        compactedAt: this.now(),
        runCount: runs.length,
        activeRunPermissionBoundaryIds: runs.flatMap((run) => run.runPermissionBoundaryId === undefined ? [] : [run.runPermissionBoundaryId])
      }
    };
    const updated: AgentSessionRecord = { ...session, metadata, updatedAt: this.now() };
    await this.repositories.agentSessions.upsert(updated);
    return updated;
  }

  async listRuns(sessionId: string) {
    const runs = await this.repositories.agentRuns.list();
    return runs.filter((run) => run.sessionId === sessionId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async messages(sessionId: string): Promise<readonly JsonObject[] | undefined> {
    const session = await this.get(sessionId);
    if (session === undefined) {
      return undefined;
    }
    const messages = session.metadata?.messages;
    return Array.isArray(messages) ? messages.filter((message): message is JsonObject => typeof message === "object" && message !== null && !Array.isArray(message)) : [];
  }

  async summary(sessionId: string): Promise<JsonObject | undefined> {
    const session = await this.get(sessionId);
    if (session === undefined) {
      return undefined;
    }
    return typeof session.metadata?.sessionSummary === "object" && session.metadata.sessionSummary !== null && !Array.isArray(session.metadata.sessionSummary) ? session.metadata.sessionSummary as JsonObject : { sessionId, runCount: (await this.listRuns(sessionId)).length };
  }

  async environment(sessionId: string) {
    const session = await this.get(sessionId);
    if (session === undefined) {
      return undefined;
    }
    return resolveSessionWorld({ session }).environment;
  }

  async sessionWorld(sessionId: string) {
    const session = await this.get(sessionId);
    if (session === undefined) {
      return undefined;
    }
    const runs = await this.listRuns(sessionId);
    const traceEvents = await this.repositories.traceEvents.query({ runIds: runs.map((run) => run.id) });
    const activeRunPermissionBoundaryIds = runs.flatMap((run) => run.runPermissionBoundaryId === undefined || isTerminalStatus(run.status) ? [] : [run.runPermissionBoundaryId]);
    return resolveSessionWorld({
      session,
      context: {
        sessionId,
        messages: await this.messages(sessionId) ?? [],
        summaries: [await this.summary(sessionId) ?? { sessionId, runCount: runs.length }],
        memoryRefs: [],
        productContextRefs: [],
        toolCallHistoryRefs: [],
        businessEffectRefs: []
      },
      permissionState: {
        sessionId,
        packageId: session.packageRef.id,
        packageVersion: session.packageRef.version,
        productId: session.productId,
        defaultDecision: "deny",
        activeRunPermissionBoundaryIds
      },
      availableTools: (await this.repositories.toolDefinitions.list()).map((tool) => ({ ...tool })),
      recentTraceRefs: traceEvents.filter((event) => runs.some((run) => run.id === event.runId)).sort((left, right) => left.sequence - right.sequence).map((event) => ({ id: event.id, runId: event.runId, sequence: event.sequence }))
    });
  }
}

export function normalizeAgentSessionRecord(session: AgentSessionRecord): AgentSessionRecord {
  const { closedAt, ...withoutClosedAt } = session;
  if (String(session.status) !== "closed") {
    return closedAt === undefined ? session : { ...withoutClosedAt, ...(session.archivedAt === undefined && session.status === "archived" ? { archivedAt: closedAt } : {}) };
  }
  const archivedAt = session.archivedAt ?? closedAt;
  return { ...withoutClosedAt, status: "archived", ...(archivedAt === undefined ? {} : { archivedAt }) };
}

function isTerminalStatus(status: string): boolean {
  return status === "succeeded" || status === "failed" || status === "cancelled" || status === "expired";
}
