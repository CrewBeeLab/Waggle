import { once } from "node:events";
import { AgentPackageNotFoundError, AgentPackageVersionMismatchError, AgentRunAlreadyTerminalError, AgentRunNotFoundError, AgentSessionNotFoundError, IdempotencyConflictError, ProductIntegrationDisabledError, RunExecutionError, evaluateToolCall } from "@crewbeelab/waggle-core";
import type { JsonObject, RunTraceEvent } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance, FastifyReply } from "fastify";
import { parseCancelRunBody, parseConfirmRunBody, parseCreateRunBody, parseExecuteRunBody, type CreateRunBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";
import { publicAgentRunView } from "./public-agent-run-view.js";

interface RegisterAgentRunHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface SessionParams {
  readonly sessionId: string;
}

interface RunParams {
  readonly runId: string;
}

interface ConfirmationParams extends RunParams {
  readonly confirmationId: string;
}

interface RunEventsQuery {
  readonly after?: string;
}

const ssePollIntervalMs = 250;
const sseHeartbeatIntervalMs = 15_000;

export function registerAgentRunHttpRoutes({ app, services }: RegisterAgentRunHttpRoutesInput): void {
  app.post<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/runs", async (request, reply) => {
    const body = parseCreateRunBody(request.body, request.params.sessionId);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_run_request" });
    }
    return createRunResponse(services, body, reply);
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId", async (request, reply) => {
    const run = await services.runs.get(request.params.runId);
    if (run === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return publicAgentRunView(run);
  });

  app.post<{ Params: RunParams }>("/waggle/v1/runs/:runId/cancel", async (request, reply) => {
    const body = parseCancelRunBody(request.body);
    try {
      return publicAgentRunView(await services.runs.cancel(request.params.runId, body.reason));
    } catch (error) {
      return sendRunMutationError(error, reply);
    }
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/run-permission-boundary", async (request, reply) => {
    const boundary = await services.runPermissionBoundaries.getForRun(request.params.runId);
    if (boundary === undefined) {
      return reply.code(404).send({ error: "run_permission_boundary_not_found", runId: request.params.runId });
    }
    return boundary;
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/events", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return { events: await services.runEvidence.listProductRunEvents(request.params.runId) };
  });

  app.get<{ Params: RunParams; Querystring: RunEventsQuery }>("/waggle/v1/runs/:runId/events/stream", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    let after = Math.max(readAfterSequence(request.query.after), readAfterSequence(readLastEventId(request.headers["last-event-id"])));
    let closed = false;
    request.raw.on("close", () => {
      closed = true;
    });
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
      "connection": "keep-alive",
      "x-accel-buffering": "no"
    });
    await writeSseRaw(reply, "retry: 1000\n\n");
    let nextHeartbeatAt = Date.now();
    while (!closed && !reply.raw.writableEnded) {
      const events = (await services.runEvidence.listProductRunEvents(request.params.runId)).filter((event) => event.sequence > after);
      const terminal = await writeRunEvents(reply, events);
      const lastEvent = events.at(-1);
      if (lastEvent !== undefined) {
        after = Math.max(after, lastEvent.sequence);
      }
      if (terminal) break;
      const run = await services.runs.get(request.params.runId);
      if (run === undefined || isTerminalRunStatus(readStringField(run, "status"))) {
        await writeHeartbeat(reply, request.params.runId, after);
        break;
      }
      if (Date.now() >= nextHeartbeatAt) {
        await writeHeartbeat(reply, request.params.runId, after);
        nextHeartbeatAt = Date.now() + sseHeartbeatIntervalMs;
      }
      await delay(ssePollIntervalMs);
    }
    if (!reply.raw.writableEnded) reply.raw.end();
    return reply;
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/trace", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return { events: await services.runEvidence.listTraceEvents(request.params.runId) };
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/audit", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return { records: await services.runEvidence.listAuditRecords(request.params.runId) };
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/permissions", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return services.runEvidence.getPermissionView(request.params.runId);
  });

  app.post<{ Params: RunParams }>("/waggle/v1/runs/:runId/permissions/explain", async (request, reply) => {
    const toolName = readStringField(request.body, "toolName");
    if (toolName === undefined) {
      return reply.code(400).send({ error: "invalid_tool_permission_explain_request", required: ["toolName"] });
    }
    const run = await services.runs.get(request.params.runId);
    if (run === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    const runPermissionBoundary = await services.runPermissionBoundaries.getForRun(request.params.runId);
    if (runPermissionBoundary === undefined) {
      return reply.code(404).send({ error: "run_permission_boundary_not_found", runId: request.params.runId });
    }
    const toolDefinition = await services.tools.get(toolName);
    const decision = evaluateToolCall({
      runPermissionBoundary,
      ...(toolDefinition === undefined ? {} : { toolDefinition }),
      request: {
        toolName,
        packageId: run.packageRef.id,
        sessionId: run.sessionId,
        workspaceId: run.workspaceId
      },
      now: new Date()
    });
    return {
      runId: request.params.runId,
      toolName,
      decision: decision.decision,
      reason: decision.reason,
      matchedRules: [runPermissionBoundary.boundaryId],
      sanitizedDetails: decision.details
    };
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/tool-calls", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return { toolCalls: await services.runEvidence.listToolCalls(request.params.runId) };
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/permission-decisions", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return { decisions: await services.runEvidence.listPermissionDecisions(request.params.runId) };
  });

  app.post<{ Params: RunParams }>("/waggle/v1/runs/:runId/execute", async (request, reply) => {
    const body = parseExecuteRunBody(request.body);
    try {
      const result = await services.runExecutions.executeRun({ runId: request.params.runId, ...body });
      return { ...result, run: publicAgentRunView(result.run) };
    } catch (error) {
      return sendRunExecutionError(error, reply);
    }
  });

  app.post<{ Params: RunParams }>("/waggle/v1/runs/:runId/confirm", async (request, reply) => recordConfirmationResponse(services, request.params.runId, request.body, reply));

  app.post<{ Params: RunParams }>("/waggle/v1/runs/:runId/confirmations", async (request, reply) => recordConfirmationResponse(services, request.params.runId, request.body, reply));

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/confirmations", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return { confirmations: await listRunConfirmations(services, request.params.runId) };
  });

  app.post<{ Params: ConfirmationParams }>("/waggle/v1/runs/:runId/confirmations/:confirmationId/decide", async (request, reply) => {
    const decision = readConfirmationDecision(request.body);
    if (decision === undefined) {
      return reply.code(400).send({ error: "invalid_confirmation_decision_request", required: ["decision"] });
    }
    const confirmedBy = readStringField(request.body, "confirmedBy") ?? readStringField(request.body, "decidedBy") ?? "waggle-client";
    return recordConfirmationResponse(services, request.params.runId, {
      proposalId: request.params.confirmationId,
      decision,
      confirmedBy,
      metadata: readJsonObjectField(request.body, "metadata") ?? { clientDecisionRoute: true }
    }, reply);
  });
}

async function listRunConfirmations(services: ControlPlaneServices, runId: string): Promise<readonly JsonObject[]> {
  const traceEvents = await services.runEvidence.listTraceEvents(runId);
  const recorded = new Map<string, JsonObject>();
  for (const event of traceEvents) {
    if (event.type !== "confirmation.recorded") continue;
    const proposalId = readStringField(event.payload, "proposalId");
    if (proposalId !== undefined) recorded.set(proposalId, event.payload);
  }

  const confirmations: JsonObject[] = [];
  for (const event of traceEvents) {
    if (event.type !== "artifact.created") continue;
    const proposal = readJsonObjectField(event.payload, "businessEffectProposal");
    const proposalId = proposal === undefined ? undefined : readStringField(proposal, "id");
    if (proposalId === undefined) continue;
    const confirmation: JsonObject = {
      id: proposalId,
      runId,
      type: "business_effect",
      status: recorded.has(proposalId) ? "decided" : "pending",
      proposal,
      traceRef: event.id
    };
    const recordedPayload = recorded.get(proposalId);
    confirmations.push(recordedPayload === undefined ? confirmation : { ...confirmation, decision: recordedPayload });
  }
  for (const [proposalId, recordedPayload] of recorded) {
    if (confirmations.some((confirmation) => confirmation.id === proposalId)) continue;
    confirmations.push({ id: proposalId, runId, type: "business_effect", status: "decided", decision: recordedPayload });
  }
  return confirmations;
}

async function recordConfirmationResponse(services: ControlPlaneServices, runId: string, requestBody: unknown, reply: FastifyReply): Promise<unknown> {
  if (!await runExists(services, runId)) {
    return reply.code(404).send({ error: "run_not_found", runId });
  }
  const body = parseConfirmRunBody(requestBody);
  if (body === undefined) {
    return reply.code(400).send({ error: "invalid_confirmation_request" });
  }
  return reply.code(201).send(await services.runEvidence.recordConfirmation(runId, body));
}

async function runExists(services: ControlPlaneServices, runId: string): Promise<boolean> {
  return await services.runs.get(runId) !== undefined;
}

async function createRunResponse(services: ControlPlaneServices, body: CreateRunBody, reply: FastifyReply): Promise<unknown> {
  try {
    const run = await services.runs.create(body);
    return reply.code(201).send(publicAgentRunView(run));
  } catch (error) {
    if (error instanceof AgentSessionNotFoundError) {
      return reply.code(404).send({ error: "session_not_found", sessionId: error.sessionId });
    }
    if (error instanceof AgentPackageNotFoundError) {
      return reply.code(404).send({ error: "agent_package_not_found", packageId: error.packageId });
    }
    if (error instanceof AgentPackageVersionMismatchError) {
      return reply.code(409).send({ error: "agent_package_version_mismatch", packageRef: error.packageRef, manifestVersion: error.manifestVersion });
    }
    if (error instanceof ProductIntegrationDisabledError) {
      return reply.code(409).send({ error: "product_integration_disabled", productId: error.productId });
    }
    if (error instanceof IdempotencyConflictError) {
      return reply.code(409).send({ error: "idempotency_conflict", scope: error.scope, key: error.key });
    }
    throw error;
  }
}

function sendRunMutationError(error: unknown, reply: FastifyReply): unknown {
  if (error instanceof AgentRunNotFoundError) {
    return reply.code(404).send({ error: "run_not_found", runId: error.runId });
  }
  if (error instanceof AgentRunAlreadyTerminalError) {
    return reply.code(409).send({ error: "run_already_terminal", runId: error.runId, status: error.status });
  }
  throw error;
}

function sendRunExecutionError(error: unknown, reply: FastifyReply): unknown {
  if (error instanceof RunExecutionError) {
    if (error.code === "run_not_found") {
      return reply.code(404).send({ error: error.code, runId: error.runId });
    }
    if (error.code === "run_not_schedulable") {
      return reply.code(409).send({ error: error.code, runId: error.runId, message: error.message });
    }
    return reply.code(404).send({ error: error.code, runId: error.runId, message: error.message });
  }
  throw error;
}

function readAfterSequence(value: string | undefined): number {
  if (value === undefined) return 0;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function readLastEventId(value: string | readonly string[] | undefined): string | undefined {
  if (typeof value === "string") return value;
  if (value === undefined) return undefined;
  return typeof value[0] === "string" ? value[0] : undefined;
}

async function writeRunEvents(reply: FastifyReply, events: readonly RunTraceEvent[]): Promise<boolean> {
  let terminal = false;
  for (const event of events) {
    await writeSseRaw(reply, `id: ${event.sequence}\n`);
    await writeSseRaw(reply, "event: run.event\n");
    await writeSseRaw(reply, `data: ${JSON.stringify(event)}\n\n`);
    terminal = terminal || isTerminalRunEvent(event.type);
  }
  return terminal;
}

async function writeHeartbeat(reply: FastifyReply, runId: string, after: number): Promise<void> {
  await writeSseRaw(reply, "event: run.heartbeat\n");
  await writeSseRaw(reply, `data: ${JSON.stringify({ runId, after })}\n\n`);
}

async function writeSseRaw(reply: FastifyReply, chunk: string): Promise<void> {
  if (reply.raw.writableEnded) return;
  if (!reply.raw.write(chunk)) {
    await once(reply.raw, "drain");
  }
}

async function delay(milliseconds: number): Promise<void> {
  await new Promise<void>((resolvePromise) => globalThis.setTimeout(resolvePromise, milliseconds));
}

function isTerminalRunEvent(type: string): boolean {
  return type === "run.succeeded" || type === "run.failed" || type === "run.cancelled" || type === "run.expired";
}

function isTerminalRunStatus(status: string | undefined): boolean {
  return status === "succeeded" || status === "failed" || status === "cancelled" || status === "expired";
}

function readConfirmationDecision(value: unknown): "confirmed" | "rejected" | "edited" | "expired" | undefined {
  const decision = readStringField(value, "decision");
  if (decision === "approve" || decision === "approved" || decision === "confirmed") return "confirmed";
  if (decision === "deny" || decision === "denied" || decision === "rejected") return "rejected";
  if (decision === "edited" || decision === "expired") return decision;
  return undefined;
}

function readStringField(value: unknown, key: string): string | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function readJsonObjectField(value: unknown, key: string): JsonObject | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return isJsonObject(found) ? found : undefined;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
