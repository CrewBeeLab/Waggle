import { createHash } from "node:crypto";
import type { AgentRunRecord, AgentSessionRecord, ProjectRecord, RunTraceEvent, TaskAttentionFeedResponse, TaskAttentionItem, TaskAttentionKind, TaskAttentionStatus } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ControlPlaneServices } from "../services.js";

const defaultAttentionLimit = 50;
const maximumAttentionLimit = 100;
const attentionEventTypes = new Set(["confirmation.required", "run.succeeded", "run.failed", "run.cancelled", "run.expired"]);
const resolvedConfirmationEventTypes = new Set(["confirmation.recorded", "confirmation.resolved", "confirmation.received"]);

interface RegisterAttentionHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface AttentionQuery {
  readonly afterCursor?: string;
  readonly limit?: string;
  /** Optional narrowing hint until caller identity is supplied by the auth plugin. */
  readonly actorRef?: string;
}

interface CursorPosition {
  readonly occurredAt: string;
  readonly eventId: string;
}

interface AttentionCandidate {
  readonly event: RunTraceEvent;
  readonly id: string;
  readonly kind: TaskAttentionKind;
  readonly position: CursorPosition;
  readonly cursor: string;
  readonly confirmationId?: string;
}

type AttentionFeedResult =
  | { readonly status: "ok"; readonly response: TaskAttentionFeedResponse }
  | { readonly status: "invalid_cursor" }
  | { readonly status: "cursor_expired"; readonly earliestCursor: string };

export function registerAttentionHttpRoutes({ app, services }: RegisterAttentionHttpRoutesInput): void {
  app.get<{ Querystring: AttentionQuery }>("/waggle/v1/attention", async (request, reply) => {
    const limit = readLimit(request.query.limit);
    if (limit === undefined) return reply.code(400).send({ error: "invalid_attention_request", field: "limit", maximum: maximumAttentionLimit });
    if (request.query.actorRef !== undefined && request.query.actorRef.trim().length === 0) {
      return reply.code(400).send({ error: "invalid_attention_request", field: "actorRef" });
    }

    const result = await createTaskAttentionFeed(services, {
      ...(request.query.afterCursor === undefined ? {} : { afterCursor: request.query.afterCursor }),
      ...(request.query.actorRef === undefined ? {} : { actorRef: request.query.actorRef }),
      limit
    });
    return sendAttentionFeedResult(reply, result);
  });
}

export async function createTaskAttentionFeed(
  services: ControlPlaneServices,
  input: { readonly afterCursor?: string; readonly actorRef?: string; readonly limit: number }
): Promise<AttentionFeedResult> {
  const after = input.afterCursor === undefined ? undefined : decodeAttentionCursor(input.afterCursor);
  if (input.afterCursor !== undefined && after === undefined) return { status: "invalid_cursor" };

  const [events, runs, sessions, projects] = await Promise.all([
    services.storage.repositories.traceEvents.query({ types: [...attentionEventTypes, ...resolvedConfirmationEventTypes] }),
    services.storage.repositories.agentRuns.list(),
    services.storage.repositories.agentSessions.list(),
    services.storage.repositories.projects.list()
  ]);
  const candidates = attentionCandidates(events);
  const earliest = candidates[0];
  const latest = candidates.at(-1);
  if (after !== undefined && earliest !== undefined && compareCursorPosition(after, earliest.position) < 0) {
    return { status: "cursor_expired", earliestCursor: earliest.cursor };
  }

  const runsById = new Map(runs.map((run) => [run.id, run]));
  const sessionsById = new Map(sessions.map((session) => [session.id, session]));
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const resolvedConfirmations = resolvedConfirmationKeys(events);
  const remaining = candidates.filter((candidate) => after === undefined || compareCursorPosition(candidate.position, after) > 0);
  const visible = remaining.flatMap((candidate) => {
    const item = publicAttentionItem(candidate, runsById, sessionsById, projectsById, resolvedConfirmations, input.actorRef);
    return item === undefined ? [] : [{ candidate, item }];
  });
  const page = visible.slice(0, input.limit);
  const hasMore = visible.length > page.length;
  const nextCursor = hasMore
    ? page.at(-1)?.candidate.cursor
    : remaining.at(-1)?.cursor ?? input.afterCursor;

  return {
    status: "ok",
    response: {
      items: page.map(({ item }) => item),
      ...(nextCursor === undefined ? {} : { nextCursor }),
      hasMore,
      retention: {
        mode: "source_event_history",
        ...(earliest === undefined ? {} : { earliestCursor: earliest.cursor }),
        ...(latest === undefined ? {} : { latestCursor: latest.cursor })
      }
    }
  };
}

function sendAttentionFeedResult(reply: FastifyReply, result: AttentionFeedResult) {
  if (result.status === "invalid_cursor") return reply.code(400).send({ error: "attention_cursor_invalid" });
  if (result.status === "cursor_expired") return reply.code(410).send({ error: "attention_cursor_expired", earliestCursor: result.earliestCursor });
  return reply.send(result.response);
}

function attentionCandidates(events: readonly RunTraceEvent[]): readonly AttentionCandidate[] {
  const sorted = events
    .filter((event) => attentionEventTypes.has(event.type) && validTimestamp(event.timestamp))
    .sort(compareTraceEvents);
  const deduplicated = new Map<string, AttentionCandidate>();
  for (const event of sorted) {
    const kind = attentionKind(event.type);
    if (kind === undefined) continue;
    const confirmationId = kind === "approval_required" ? readConfirmationId(event) : undefined;
    const logicalSource = kind === "approval_required" ? `${event.runId}:approval:${confirmationId ?? event.id}` : `${event.runId}:terminal:${kind}`;
    const id = `attn_${createHash("sha256").update(logicalSource).digest("hex").slice(0, 32)}`;
    if (deduplicated.has(id)) continue;
    const position = { occurredAt: event.timestamp, eventId: event.id };
    deduplicated.set(id, {
      event,
      id,
      kind,
      position,
      cursor: encodeAttentionCursor(position),
      ...(confirmationId === undefined ? {} : { confirmationId })
    });
  }
  return [...deduplicated.values()];
}

function publicAttentionItem(
  candidate: AttentionCandidate,
  runsById: ReadonlyMap<string, AgentRunRecord>,
  sessionsById: ReadonlyMap<string, AgentSessionRecord>,
  projectsById: ReadonlyMap<string, ProjectRecord>,
  resolvedConfirmations: ReadonlySet<string>,
  actorRef?: string
): TaskAttentionItem | undefined {
  const run = runsById.get(candidate.event.runId);
  if (run === undefined || run.projectId === undefined || (actorRef !== undefined && run.actorUserId !== actorRef)) return undefined;
  const project = projectsById.get(run.projectId);
  const session = sessionsById.get(run.sessionId);
  if (!currentlyVisible(run, session, project)) return undefined;

  if (candidate.kind === "approval_required") {
    const resolved = candidate.confirmationId !== undefined && resolvedConfirmations.has(`${run.id}:${candidate.confirmationId}`);
    const requiresAction = !resolved && run.status === "waiting_for_confirmation";
    return attentionItem(candidate, run, requiresAction ? "pending" : "resolved", requiresAction, "Approval required");
  }

  const expectedRunStatus = candidate.kind === "completed" ? "succeeded" : candidate.kind;
  if (run.status !== expectedRunStatus) return undefined;
  return attentionItem(candidate, run, terminalStatus(candidate.kind), false, terminalTitle(candidate.kind));
}

function currentlyVisible(run: AgentRunRecord, session: AgentSessionRecord | undefined, project: ProjectRecord | undefined): boolean {
  return project?.status === "active"
    && session !== undefined
    && session.projectId === project.id
    && session.id === run.sessionId
    && session.actorUserId === run.actorUserId;
}

function attentionItem(candidate: AttentionCandidate, run: AgentRunRecord, status: TaskAttentionStatus, requiresAction: boolean, title: string): TaskAttentionItem {
  return {
    id: candidate.id,
    cursor: candidate.cursor,
    projectId: run.projectId as string,
    sessionId: run.sessionId,
    runId: run.id,
    kind: candidate.kind,
    occurredAt: candidate.event.timestamp,
    requiresAction,
    title,
    status
  };
}

function resolvedConfirmationKeys(events: readonly RunTraceEvent[]): ReadonlySet<string> {
  const resolved = new Set<string>();
  for (const event of events) {
    if (!resolvedConfirmationEventTypes.has(event.type)) continue;
    const confirmationId = readConfirmationId(event);
    if (confirmationId !== undefined) resolved.add(`${event.runId}:${confirmationId}`);
  }
  return resolved;
}

function readConfirmationId(event: RunTraceEvent): string | undefined {
  for (const value of [event.payload.confirmationId, event.payload.proposalId]) {
    if (typeof value === "string" && value.length > 0) return value;
  }
  return undefined;
}

function attentionKind(eventType: string): TaskAttentionKind | undefined {
  if (eventType === "confirmation.required") return "approval_required";
  if (eventType === "run.succeeded") return "completed";
  if (eventType === "run.failed") return "failed";
  if (eventType === "run.cancelled") return "cancelled";
  if (eventType === "run.expired") return "expired";
  return undefined;
}

function terminalStatus(kind: Exclude<TaskAttentionKind, "approval_required">): TaskAttentionStatus {
  return kind === "completed" ? "succeeded" : kind;
}

function terminalTitle(kind: Exclude<TaskAttentionKind, "approval_required">): string {
  if (kind === "completed") return "Task completed";
  if (kind === "failed") return "Task failed";
  if (kind === "cancelled") return "Task cancelled";
  return "Task expired";
}

function readLimit(value: string | undefined): number | undefined {
  if (value === undefined) return defaultAttentionLimit;
  if (!/^[1-9][0-9]*$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed <= maximumAttentionLimit ? parsed : undefined;
}

function validTimestamp(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

function compareTraceEvents(left: RunTraceEvent, right: RunTraceEvent): number {
  return compareCursorPosition({ occurredAt: left.timestamp, eventId: left.id }, { occurredAt: right.timestamp, eventId: right.id });
}

function compareCursorPosition(left: CursorPosition, right: CursorPosition): number {
  return Date.parse(left.occurredAt) - Date.parse(right.occurredAt) || left.eventId.localeCompare(right.eventId);
}

export function encodeAttentionCursor(position: CursorPosition): string {
  return Buffer.from(JSON.stringify({ v: 1, t: position.occurredAt, e: position.eventId }), "utf8").toString("base64url");
}

function decodeAttentionCursor(cursor: string): CursorPosition | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) return undefined;
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Record<string, unknown>;
    if (value.v !== 1 || typeof value.t !== "string" || typeof value.e !== "string" || value.e.length === 0 || !validTimestamp(value.t)) return undefined;
    const position = { occurredAt: value.t, eventId: value.e };
    return encodeAttentionCursor(position) === cursor ? position : undefined;
  } catch {
    return undefined;
  }
}
