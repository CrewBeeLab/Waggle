import type { JsonObject, ModelConnection } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance } from "fastify";
import { createModelConnectionRecord, ModelConnectionConfigError, parseCreateModelConnectionRequest } from "../model-connection-record.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterModelHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

export function registerModelHttpRoutes({ app, services }: RegisterModelHttpRoutesInput): void {
  app.get("/waggle/v1/model-catalog", async () => services.modelCatalog);

  app.get("/waggle/v1/model-connections", async () => ({
    modelConnections: await services.storage.repositories.modelConnections.list()
  }));

  app.get<{ Params: { readonly connectionId: string } }>("/waggle/v1/model-connections/:connectionId", async (request, reply) => {
    const connection = await services.storage.repositories.modelConnections.get(request.params.connectionId);
    return connection === undefined ? reply.code(404).send({ error: "model_connection_not_found", connectionId: request.params.connectionId }) : connection;
  });

  app.post("/waggle/v1/model-connections", async (request, reply) => {
    const parsed = parseCreateModelConnectionRequest(request.body);
    if (parsed === undefined) return reply.code(400).send({ error: "invalid_model_connection_request" });
    const id = parsed.id;
    const existing = id === undefined ? undefined : await services.storage.repositories.modelConnections.get(id);
    let connection: ModelConnection;
    try {
      connection = createModelConnectionRecord({ request: parsed, catalog: services.modelCatalog, ...(existing === undefined ? {} : { existing }) });
    } catch (error) {
      if (error instanceof ModelConnectionConfigError) return reply.code(400).send({ error: error.code, ...error.details });
      throw error;
    }
    await services.storage.repositories.modelConnections.upsert(connection);
    return reply.code(existing === undefined ? 201 : 200).send(connection);
  });

  app.patch<{ Params: { readonly connectionId: string } }>("/waggle/v1/model-connections/:connectionId", async (request, reply) => {
    const existing = await services.storage.repositories.modelConnections.get(request.params.connectionId);
    if (existing === undefined) return reply.code(404).send({ error: "model_connection_not_found", connectionId: request.params.connectionId });
    const body = asRecord(request.body);
    const status = body.status === "active" || body.status === "disabled" ? body.status : undefined;
    if (status === undefined) return reply.code(400).send({ error: "invalid_model_connection_patch" });
    const updated: ModelConnection = { ...existing, status, updatedAt: new Date().toISOString() };
    await services.storage.repositories.modelConnections.upsert(updated);
    return updated;
  });
}

function asRecord(value: unknown): JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonObject : {};
}

function readString(value: JsonObject, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.trim().length > 0 ? found.trim() : undefined;
}
