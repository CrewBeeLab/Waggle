import { AgentPackageNotFoundError, AgentPackageVersionMismatchError, AgentSessionNotFoundError } from "@crewbeelab/beeloop-core";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ControlPlaneConfig } from "./config.js";
import { parseCreateRunBody, parseCreateSessionBody } from "./request-parsers.js";
import type { CreateRunBody } from "./request-parsers.js";
import type { ControlPlaneServices } from "./services.js";

interface RegisterControlPlaneHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly config: ControlPlaneConfig;
  readonly services: ControlPlaneServices;
}

interface SessionParams {
  readonly sessionId: string;
}

interface RunParams {
  readonly runId: string;
}

export function registerControlPlaneHttpRoutes({ app, config, services }: RegisterControlPlaneHttpRoutesInput): void {
  app.get("/beeloop/v1/health", async () => ({
    status: "ok",
    appName: config.appName,
    storage: await services.storageHealth(),
    ordinaryUserHarnessUi: config.ordinaryUserHarnessUi
  }));

  app.get("/beeloop/v1/system/storage", async () => ({
    ...services.storageProfileInfo(),
    health: await services.storageHealth(),
    hidesSecrets: true
  }));

  app.post("/beeloop/v1/sessions", async (request, reply) => {
    const body = parseCreateSessionBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_session_request" });
    }
    const session = await services.sessions.create(body);
    return reply.code(201).send(session);
  });

  app.get<{ Params: SessionParams }>("/beeloop/v1/sessions/:sessionId", async (request, reply) => {
    const session = await services.sessions.get(request.params.sessionId);
    if (session === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return session;
  });

  app.post<{ Params: SessionParams }>("/beeloop/v1/sessions/:sessionId/runs", async (request, reply) => {
    const body = parseCreateRunBody(request.body, request.params.sessionId);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_run_request" });
    }
    return createRunResponse(services, body, reply);
  });

  app.post("/beeloop/v1/runs", async (request, reply) => {
    const body = parseCreateRunBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_run_request" });
    }
    return createRunResponse(services, body, reply);
  });

  app.get<{ Params: RunParams }>("/beeloop/v1/runs/:runId", async (request, reply) => {
    const run = await services.runs.get(request.params.runId);
    if (run === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return run;
  });

  app.get<{ Params: RunParams }>("/beeloop/v1/runs/:runId/run-permission-boundary", async (request, reply) => {
    const boundary = await services.runPermissionBoundaries.getForRun(request.params.runId);
    if (boundary === undefined) {
      return reply.code(404).send({ error: "run_permission_boundary_not_found", runId: request.params.runId });
    }
    return boundary;
  });
}

async function createRunResponse(services: ControlPlaneServices, body: CreateRunBody, reply: FastifyReply): Promise<unknown> {
  try {
    const run = await services.runs.create(body);
    return reply.code(201).send(run);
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
    throw error;
  }
}
