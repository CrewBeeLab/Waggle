import type { ControlPlaneConfig } from "./config.js";
import { defaultControlPlaneConfig } from "./config.js";
import fastify, { type FastifyInstance } from "fastify";
import type { JsonObject, PackageRef } from "@crewbeelab/beeloop-sdk";
import { AgentSessionNotFoundError } from "@crewbeelab/beeloop-core";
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

interface CreateSessionBody {
  readonly id?: string;
  readonly productId: string;
  readonly productSessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageRef: PackageRef;
  readonly environmentId?: string;
}

interface CreateRunBody {
  readonly id?: string;
  readonly sessionId: string;
  readonly productId?: string;
  readonly workspaceId?: string;
  readonly actorUserId?: string;
  readonly packageRef?: PackageRef;
  readonly inputRef?: string;
  readonly input?: JsonObject;
  readonly permissionBoundaryId?: string;
  readonly workerId?: string;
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

function parseCreateSessionBody(value: unknown): CreateSessionBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const productId = readRequiredString(value, "productId");
  const productSessionId = readRequiredString(value, "productSessionId");
  const workspaceId = readRequiredString(value, "workspaceId");
  const actorUserId = readRequiredString(value, "actorUserId");
  const packageRef = readPackageRef(value.packageRef);
  const id = readOptionalString(value, "id");
  const environmentId = readOptionalString(value, "environmentId");
  if (productId === undefined || productSessionId === undefined || workspaceId === undefined || actorUserId === undefined || packageRef === undefined) {
    return undefined;
  }
  return {
    productId,
    productSessionId,
    workspaceId,
    actorUserId,
    packageRef,
    ...(id === undefined ? {} : { id }),
    ...(environmentId === undefined ? {} : { environmentId })
  };
}

function parseCreateRunBody(value: unknown, sessionIdFromPath?: string): CreateRunBody | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const sessionId = sessionIdFromPath ?? readRequiredString(value, "sessionId");
  if (sessionId === undefined) {
    return undefined;
  }
  const packageRef = readPackageRef(value.packageRef);
  const id = readOptionalString(value, "id");
  const productId = readOptionalString(value, "productId");
  const workspaceId = readOptionalString(value, "workspaceId");
  const actorUserId = readOptionalString(value, "actorUserId");
  const inputRef = readOptionalString(value, "inputRef");
  const permissionBoundaryId = readOptionalString(value, "permissionBoundaryId");
  const workerId = readOptionalString(value, "workerId");
  return {
    sessionId,
    ...(id === undefined ? {} : { id }),
    ...(productId === undefined ? {} : { productId }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
    ...(actorUserId === undefined ? {} : { actorUserId }),
    ...(packageRef === undefined ? {} : { packageRef }),
    ...(inputRef === undefined ? {} : { inputRef }),
    ...(isJsonObject(value.input) ? { input: value.input } : {}),
    ...(permissionBoundaryId === undefined ? {} : { permissionBoundaryId }),
    ...(workerId === undefined ? {} : { workerId })
  };
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRequiredString(value: JsonObject, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function readOptionalString(value: JsonObject, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function readPackageRef(value: unknown): PackageRef | undefined {
  if (!isJsonObject(value)) {
    return undefined;
  }
  const id = readRequiredString(value, "id");
  const version = readRequiredString(value, "version");
  return id === undefined || version === undefined ? undefined : { id, version };
}
