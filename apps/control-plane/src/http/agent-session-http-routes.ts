import type { FastifyInstance } from "fastify";
import { parseCreateSessionBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterAgentSessionHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface SessionParams {
  readonly sessionId: string;
}

export function registerAgentSessionHttpRoutes({ app, services }: RegisterAgentSessionHttpRoutesInput): void {
  app.post("/waggle/v1/sessions", async (request, reply) => {
    const body = parseCreateSessionBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_session_request" });
    }
    const session = await services.sessions.create(body);
    return reply.code(201).send(session);
  });

  app.get<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId", async (request, reply) => {
    const session = await services.sessions.get(request.params.sessionId);
    if (session === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return session;
  });
}
