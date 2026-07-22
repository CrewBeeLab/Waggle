import type { ActiveTaskItem, ActiveTaskSnapshotResponse, ActiveTaskStatus, AgentRunRecord, AgentSessionRecord, ProjectRecord, RunStatus, RunTraceEvent } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance } from "fastify";
import type { ControlPlaneServices } from "../services.js";

const defaultActiveTaskLimit = 50;
const maximumActiveTaskLimit = 100;

interface RegisterActiveTaskHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface ActiveTaskQuery {
  readonly cursor?: string;
  readonly limit?: string;
  /** Optional narrowing hint until caller identity is supplied by the auth plugin. */
  readonly actorRef?: string;
}

interface ActiveTaskCursor {
  readonly snapshotAt: string;
  readonly createdAt: string;
  readonly runId: string;
}

interface ActiveTaskCandidate {
  readonly run: AgentRunRecord;
  readonly item: ActiveTaskItem;
  readonly position: ActiveTaskCursor;
}

export function registerActiveTaskHttpRoutes({ app, services }: RegisterActiveTaskHttpRoutesInput): void {
  app.get<{ Querystring: ActiveTaskQuery }>("/waggle/v1/active-tasks", async (request, reply) => {
    const limit = readLimit(request.query.limit);
    if (limit === undefined) return reply.code(400).send({ error: "invalid_active_task_request", field: "limit", maximum: maximumActiveTaskLimit });
    if (request.query.actorRef !== undefined && request.query.actorRef.trim().length === 0) {
      return reply.code(400).send({ error: "invalid_active_task_request", field: "actorRef" });
    }
    const cursor = request.query.cursor === undefined ? undefined : decodeActiveTaskCursor(request.query.cursor);
    if (request.query.cursor !== undefined && cursor === undefined) {
      return reply.code(400).send({ error: "active_task_cursor_invalid" });
    }
    return createActiveTaskSnapshot(services, {
      ...(cursor === undefined ? {} : { cursor }),
      ...(request.query.actorRef === undefined ? {} : { actorRef: request.query.actorRef }),
      limit
    });
  });
}

export async function createActiveTaskSnapshot(
  services: ControlPlaneServices,
  input: { readonly cursor?: ActiveTaskCursor; readonly actorRef?: string; readonly limit: number }
): Promise<ActiveTaskSnapshotResponse> {
  const snapshotAt = input.cursor?.snapshotAt ?? new Date().toISOString();
  const [runs, sessions, projects] = await Promise.all([
    services.storage.repositories.agentRuns.list(),
    services.storage.repositories.agentSessions.list(),
    services.storage.repositories.projects.list()
  ]);
  const activeRunIds = runs.filter((run) => activeTaskStatus(run.status) !== undefined).map((run) => run.id);
  const events = await services.storage.repositories.traceEvents.query({ runIds: activeRunIds });
  const sessionsById = new Map(sessions.map((session) => [session.id, session]));
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const latestSequenceByRunId = latestEventSequences(events);
  const candidates = runs
    .flatMap((run) => {
      const candidate = activeTaskCandidate(run, sessionsById, projectsById, latestSequenceByRunId, snapshotAt, input.actorRef);
      return candidate === undefined ? [] : [candidate];
    })
    .sort(compareCandidates)
    .filter((candidate) => input.cursor === undefined || comparePositions(candidate.position, input.cursor) > 0);
  const page = candidates.slice(0, input.limit);
  const hasMore = candidates.length > page.length;
  const last = page.at(-1);
  return {
    items: page.map((candidate) => candidate.item),
    snapshotAt,
    ...(hasMore && last !== undefined ? { nextCursor: encodeActiveTaskCursor(last.position) } : {}),
    hasMore
  };
}

function activeTaskCandidate(
  run: AgentRunRecord,
  sessionsById: ReadonlyMap<string, AgentSessionRecord>,
  projectsById: ReadonlyMap<string, ProjectRecord>,
  latestSequenceByRunId: ReadonlyMap<string, number>,
  snapshotAt: string,
  actorRef?: string
): ActiveTaskCandidate | undefined {
  const status = activeTaskStatus(run.status);
  if (status === undefined || run.projectId === undefined || !validTimestamp(run.createdAt) || Date.parse(run.createdAt) > Date.parse(snapshotAt)) return undefined;
  if (actorRef !== undefined && run.actorUserId !== actorRef) return undefined;
  const session = sessionsById.get(run.sessionId);
  const project = projectsById.get(run.projectId);
  if (!currentlyVisible(run, session, project)) return undefined;
  const updatedAt = validTimestamp(run.updatedAt ?? "") ? run.updatedAt as string : validTimestamp(run.startedAt ?? "") ? run.startedAt as string : run.createdAt;
  return {
    run,
    item: {
      projectId: run.projectId,
      sessionId: run.sessionId,
      runId: run.id,
      status,
      updatedAt,
      requiresAction: status === "waiting_confirmation",
      eventSequence: latestSequenceByRunId.get(run.id) ?? 0
    },
    position: { snapshotAt, createdAt: run.createdAt, runId: run.id }
  };
}

function currentlyVisible(run: AgentRunRecord, session: AgentSessionRecord | undefined, project: ProjectRecord | undefined): boolean {
  return project?.status === "active"
    && session !== undefined
    && session.status !== "archived"
    && session.projectId === project.id
    && session.id === run.sessionId
    && session.actorUserId === run.actorUserId;
}

function activeTaskStatus(status: RunStatus): ActiveTaskStatus | undefined {
  if (status === "created" || status === "worker_scheduled") return "queued";
  if (["project_resolved", "workspace_resolved", "session_resolved", "package_loaded", "permission_boundary_compiled", "workspace_view_created", "context_packed"].includes(status)) return "starting";
  if (status === "running" || status === "waiting_for_tool") return "running";
  if (status === "waiting_for_confirmation") return "waiting_confirmation";
  return undefined;
}

function latestEventSequences(events: readonly RunTraceEvent[]): ReadonlyMap<string, number> {
  const latest = new Map<string, number>();
  for (const event of events) latest.set(event.runId, Math.max(latest.get(event.runId) ?? 0, event.sequence));
  return latest;
}

function readLimit(value: string | undefined): number | undefined {
  if (value === undefined) return defaultActiveTaskLimit;
  if (!/^[1-9][0-9]*$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed <= maximumActiveTaskLimit ? parsed : undefined;
}

function validTimestamp(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

function compareCandidates(left: ActiveTaskCandidate, right: ActiveTaskCandidate): number {
  return comparePositions(left.position, right.position);
}

function comparePositions(left: Pick<ActiveTaskCursor, "createdAt" | "runId">, right: Pick<ActiveTaskCursor, "createdAt" | "runId">): number {
  return Date.parse(left.createdAt) - Date.parse(right.createdAt) || left.runId.localeCompare(right.runId);
}

export function encodeActiveTaskCursor(cursor: ActiveTaskCursor): string {
  return Buffer.from(JSON.stringify({ v: 1, s: cursor.snapshotAt, c: cursor.createdAt, r: cursor.runId }), "utf8").toString("base64url");
}

function decodeActiveTaskCursor(value: string): ActiveTaskCursor | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return undefined;
  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Record<string, unknown>;
    if (decoded.v !== 1 || typeof decoded.s !== "string" || typeof decoded.c !== "string" || typeof decoded.r !== "string" || decoded.r.length === 0 || !validTimestamp(decoded.s) || !validTimestamp(decoded.c)) return undefined;
    const cursor = { snapshotAt: decoded.s, createdAt: decoded.c, runId: decoded.r };
    return encodeActiveTaskCursor(cursor) === value ? cursor : undefined;
  } catch {
    return undefined;
  }
}
