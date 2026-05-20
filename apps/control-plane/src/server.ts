import type { ControlPlaneConfig } from "./config.js";
import { defaultControlPlaneConfig } from "./config.js";
import fastify, { type FastifyInstance } from "fastify";
import { AgentSessionNotFoundError } from "@crewbeelab/beeloop-core";
import { parseCreateRunBody, parseCreateSessionBody } from "./control-plane-request-body.js";
import { controlPlanePlugins } from "./plugins/index.js";
import { controlPlaneRoutes } from "./routes/index.js";
import { createControlPlaneServices, type ControlPlaneServices } from "./services.js";

export interface ControlPlaneServerPlan {
  readonly framework: "fastify";
  readonly host: string;
  readonly port: number;
  readonly pluginIds: readonly string[];
  readonly routeCount: number;
  readonly routePrefixes: readonly ["/beeloop/v1"];
  readonly implementationStatus: "contract_skeleton";
}

export function createControlPlaneServerPlan(config: ControlPlaneConfig = defaultControlPlaneConfig): ControlPlaneServerPlan {
  return {
    framework: config.framework,
    host: config.http.host,
    port: config.http.port,
    pluginIds: controlPlanePlugins.map((plugin) => plugin.id),
    routeCount: controlPlaneRoutes.length,
    routePrefixes: ["/beeloop/v1"],
    implementationStatus: config.implementationStatus
  };
}

export const controlPlaneServerPlan = createControlPlaneServerPlan();

export interface CreateControlPlaneAppOptions {
  readonly config?: ControlPlaneConfig;
  readonly services?: ControlPlaneServices;
}

export interface ControlPlaneAppHandle {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface SessionParams {
  readonly sessionId: string;
}

interface RunParams {
  readonly runId: string;
}

export async function createControlPlaneApp(options: CreateControlPlaneAppOptions = {}): Promise<ControlPlaneAppHandle> {
  const config = options.config ?? defaultControlPlaneConfig;
  const services = options.services ?? await createControlPlaneServices(config);
  const app = fastify({ logger: false });

  app.addHook("onClose", async () => {
    await services.close();
  });

  app.get("/beeloop/v1/health", async () => ({
    status: "ok",
    appName: config.appName,
    version: config.version,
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
    try {
      const run = await services.runs.create(body);
      return reply.code(201).send(run);
    } catch (error) {
      if (error instanceof AgentSessionNotFoundError) {
        return reply.code(404).send({ error: "session_not_found", sessionId: error.sessionId });
      }
      throw error;
    }
  });

  app.post("/beeloop/v1/runs", async (request, reply) => {
    const body = parseCreateRunBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_run_request" });
    }
    try {
      const run = await services.runs.create(body);
      return reply.code(201).send(run);
    } catch (error) {
      if (error instanceof AgentSessionNotFoundError) {
        return reply.code(404).send({ error: "session_not_found", sessionId: error.sessionId });
      }
      throw error;
    }
  });

  app.get<{ Params: RunParams }>("/beeloop/v1/runs/:runId", async (request, reply) => {
    const run = await services.runs.get(request.params.runId);
    if (run === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return run;
  });

  return { app, services };
}
