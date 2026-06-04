import { AgentPackageNotFoundError, AgentPackageVersionMismatchError, AgentRunAlreadyTerminalError, AgentRunNotFoundError, AgentSessionNotFoundError, IdempotencyConflictError, ProductIntegrationDisabledError, RunExecutionError } from "@crewbeelab/waggle-core";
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
