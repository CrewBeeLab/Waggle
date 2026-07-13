import type { FastifyInstance } from "fastify";
import { parseCreateSessionBody, parseCreateSessionProviderProfileBody, parseUpdateSessionBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";
import { publicAgentRunView } from "./public-agent-run-view.js";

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

  app.patch<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId", async (request, reply) => {
    const body = parseUpdateSessionBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_session_update_request" });
    }
    const session = await services.sessions.update(request.params.sessionId, body);
    if (session === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return session;
  });

  app.get<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/messages", async (request, reply) => {
    const messages = await services.sessions.messages(request.params.sessionId);
    if (messages === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return { messages };
  });

  app.get<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/summary", async (request, reply) => {
    const summary = await services.sessions.summary(request.params.sessionId);
    if (summary === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return summary;
  });

  app.get<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/environment", async (request, reply) => {
    const environment = await services.sessions.environment(request.params.sessionId);
    if (environment === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return environment;
  });

  app.get<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/runs", async (request, reply) => {
    await services.runExecutions.reapExpiredRuns();
    if (await services.sessions.get(request.params.sessionId) === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    const runs = await services.sessions.listRuns(request.params.sessionId);
    return { runs: runs.map(publicAgentRunView) };
  });

  app.get<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/session-world", async (request, reply) => {
    const sessionWorld = await services.sessions.sessionWorld(request.params.sessionId);
    if (sessionWorld === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return sessionWorld;
  });

  app.post<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/provider-profile", async (request, reply) => {
    const session = await services.sessions.get(request.params.sessionId);
    if (session === undefined) return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    if (session.projectId === undefined) return reply.code(409).send({ error: "session_project_required", sessionId: request.params.sessionId });
    const body = parseCreateSessionProviderProfileBody(request.body);
    if (body === undefined) return reply.code(400).send({ error: "invalid_session_provider_profile_request" });
    const now = new Date().toISOString();
    const profile = {
      id: `spp_${session.id}`,
      projectId: session.projectId,
      sessionId: session.id,
      agentPackageId: session.packageRef.id,
      profileName: body.profileName,
      ...(body.enabledOptionalTools === undefined ? {} : { enabledOptionalTools: body.enabledOptionalTools }),
      ...(body.enabledOptionalContexts === undefined ? {} : { enabledOptionalContexts: body.enabledOptionalContexts }),
      ...(body.enabledOptionalCallbacks === undefined ? {} : { enabledOptionalCallbacks: body.enabledOptionalCallbacks }),
      ...(body.selectedConfirmationBridge === undefined ? {} : { selectedConfirmationBridge: body.selectedConfirmationBridge }),
      ...(body.policyOverrides === undefined ? {} : { policyOverrides: body.policyOverrides }),
      createdAt: (await services.storage.repositories.sessionProviderProfiles.get(`spp_${session.id}`))?.createdAt ?? now,
      updatedAt: now
    };
    await services.storage.repositories.sessionProviderProfiles.upsert(profile);
    return reply.code(201).send(profile);
  });

  app.get<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/provider-profile", async (request, reply) => {
    if (await services.sessions.get(request.params.sessionId) === undefined) return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    const profile = (await services.storage.repositories.sessionProviderProfiles.list()).find((candidate) => candidate.sessionId === request.params.sessionId);
    if (profile === undefined) return reply.code(404).send({ error: "session_provider_profile_not_found", sessionId: request.params.sessionId });
    return profile;
  });

  app.post<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/compact", async (request, reply) => {
    const session = await services.sessions.compact(request.params.sessionId);
    if (session === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return session;
  });

  app.post<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/archive", async (request, reply) => {
    const session = await services.sessions.archive(request.params.sessionId);
    if (session === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return session;
  });

  app.post<{ Params: SessionParams }>("/waggle/v1/sessions/:sessionId/close", async (request, reply) => {
    const session = await services.sessions.archive(request.params.sessionId);
    if (session === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId });
    }
    return session;
  });
}
