import { AgentPackageNotFoundError, AgentPackageVersionMismatchError, AgentResolutionError, AgentRunAlreadyTerminalError, AgentRunNotFoundError, AgentSessionArchivedError, AgentSessionNotFoundError, IdempotencyConflictError, ProductIntegrationDisabledError, ProviderHttpClient, ProviderResolutionError, RunExecutionError, RunModelPolicyError, evaluateToolCall, providerCredentialResolverFromEnv } from "@crewbeelab/waggle-core";
import type { AgentRunRecord, JsonObject } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance, FastifyReply } from "fastify";
import { parseCancelRunBody, parseConfirmRunBody, parseCreateRunBody, parseExecuteRunBody, type CreateRunBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";
import { publicAgentRunView } from "./public-agent-run-view.js";
import { streamRunEventsAsSse, type RunEventsQuery } from "./run-event-sse-stream.js";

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

interface ConfirmationOnlyParams {
  readonly confirmationId: string;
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
      return publicAgentRunView(await services.runExecutions.cancelRun(request.params.runId, body.reason));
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

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/provider-surface", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    const surface = await findRunProviderSurface(services, request.params.runId);
    if (surface === undefined) return reply.code(404).send({ error: "run_provider_surface_not_found", runId: request.params.runId });
    return { runProviderSurface: surface };
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/provider-surface/explain", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    const surface = await findRunProviderSurface(services, request.params.runId);
    if (surface === undefined) return reply.code(404).send({ error: "run_provider_surface_not_found", runId: request.params.runId });
    return { runId: request.params.runId, explain: surface.explain };
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/run-model-surface", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    const surface = await findRunModelSurface(services, request.params.runId);
    if (surface === undefined) return reply.code(404).send({ error: "run_model_surface_not_found", runId: request.params.runId });
    return { runModelSurface: surface };
  });

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/run-model-surface/explain", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    const surface = await findRunModelSurface(services, request.params.runId);
    if (surface === undefined) return reply.code(404).send({ error: "run_model_surface_not_found", runId: request.params.runId });
    return { runId: request.params.runId, explain: surface.explain };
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
    return streamRunEventsAsSse({ services, request, reply, runId: request.params.runId });
  });

  app.get<{ Params: RunParams; Querystring: RunEventsQuery }>("/waggle/v1/runs/:runId/events:stream", async (request, reply) => {
    if (!await runExists(services, request.params.runId)) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return streamRunEventsAsSse({ services, request, reply, runId: request.params.runId });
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

  app.get<{ Params: RunParams }>("/waggle/v1/runs/:runId/evidence", async (request, reply) => {
    const run = await services.runs.get(request.params.runId);
    if (run === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    const [boundary, providerSurface, modelSurface, events, trace, audit, toolCalls, permissionDecisions, permissions, confirmations, workspaceOperations, artifacts, diff] = await Promise.all([
      services.runPermissionBoundaries.getForRun(request.params.runId),
      findRunProviderSurface(services, request.params.runId),
      findRunModelSurface(services, request.params.runId),
      services.runEvidence.listProductRunEvents(request.params.runId),
      services.runEvidence.listTraceEvents(request.params.runId),
      services.runEvidence.listAuditRecords(request.params.runId),
      services.runEvidence.listToolCalls(request.params.runId),
      services.runEvidence.listPermissionDecisions(request.params.runId),
      services.runEvidence.getPermissionView(request.params.runId),
      listRunConfirmations(services, request.params.runId),
      services.runEvidence.listWorkspaceFileOperations(request.params.runId),
      services.runEvidence.listWorkspaceArtifacts(request.params.runId),
      services.runEvidence.getWorkspaceDiffSummary(request.params.runId)
    ]);
    return {
      run: { ...publicAgentRunView(run), runId: run.id },
      workspace: {
        ...(run.projectId === undefined ? {} : { projectId: run.projectId }),
        workspaceId: run.workspaceId,
        ...(run.workspaceViewId === undefined ? {} : { workspaceViewId: run.workspaceViewId })
      },
      ...(boundary === undefined ? {} : { runPermissionBoundary: boundary }),
      ...(providerSurface === undefined ? {} : { runProviderSurface: providerSurface }),
      ...(modelSurface === undefined ? {} : { runModelSurface: modelSurface }),
      events,
      trace,
      audit,
      toolCalls,
      permissionDecisions,
      permissions,
      confirmations,
      workspaceOperations,
      artifacts,
      diff,
      redaction: { secretsIncluded: false, rawCredentialsIncluded: false, payloads: "redacted_or_summary" }
    };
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

  app.get<{ Params: ConfirmationOnlyParams }>("/waggle/v1/confirmations/:confirmationId", async (request, reply) => {
    const found = await findConfirmation(services, request.params.confirmationId);
    if (found === undefined) {
      return reply.code(404).send({ error: "confirmation_not_found", confirmationId: request.params.confirmationId });
    }
    return found.confirmation;
  });

  app.post<{ Params: ConfirmationOnlyParams }>("/waggle/v1/confirmations/:confirmationId/decide", async (request, reply) => {
    const found = await findConfirmation(services, request.params.confirmationId);
    if (found === undefined) {
      return reply.code(404).send({ error: "confirmation_not_found", confirmationId: request.params.confirmationId });
    }
    const decision = readConfirmationDecision(request.body);
    if (decision === undefined) {
      return reply.code(400).send({ error: "invalid_confirmation_decision_request", required: ["decision"] });
    }
    const confirmedBy = readStringField(request.body, "confirmedBy") ?? readStringField(request.body, "decidedBy") ?? "waggle-client";
    return recordConfirmationResponse(services, found.runId, {
      proposalId: request.params.confirmationId,
      decision,
      confirmedBy,
      metadata: readJsonObjectField(request.body, "metadata") ?? { clientDecisionRoute: true, topLevelConfirmationRoute: true }
    }, reply);
  });
}

async function findConfirmation(services: ControlPlaneServices, confirmationId: string): Promise<{ readonly runId: string; readonly confirmation: JsonObject } | undefined> {
  const runs = await services.storage.repositories.agentRuns.list();
  for (const run of runs) {
    const confirmation = (await listRunConfirmations(services, run.id)).find((candidate) => readStringField(candidate, "id") === confirmationId);
    if (confirmation !== undefined) return { runId: run.id, confirmation };
  }
  return undefined;
}

async function findRunProviderSurface(services: ControlPlaneServices, runId: string) {
  return (await services.storage.repositories.runProviderSurfaces.list()).find((surface) => surface.runId === runId);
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
    const descriptor = recorded.has(proposalId) || proposal === undefined ? undefined : await describeRunConfirmation(services, runId, proposalId, proposal);
    const recordedPayload = recorded.get(proposalId);
    confirmations.push(recordedPayload === undefined ? { ...confirmation, ...(descriptor === undefined ? {} : { descriptor }) } : { ...confirmation, decision: recordedPayload });
  }
  for (const [proposalId, recordedPayload] of recorded) {
    if (confirmations.some((confirmation) => confirmation.id === proposalId)) continue;
    confirmations.push({ id: proposalId, runId, type: "business_effect", status: "decided", decision: recordedPayload });
  }
  return confirmations;
}

async function describeRunConfirmation(services: ControlPlaneServices, runId: string, proposalId: string, proposal: JsonObject): Promise<JsonObject | undefined> {
  const surface = await findRunProviderSurface(services, runId);
  const bridge = surface?.confirmations[0];
  if (surface === undefined || bridge === undefined) return undefined;
  const installation = await services.storage.repositories.providerInstallations.get(bridge.providerInstallationId);
  if (installation === undefined || installation.status !== "active") return undefined;
  const response = await new ProviderHttpClient({ credentialResolver: providerCredentialResolverFromEnv }).describeConfirmation({
    installation,
    projectId: surface.projectId,
    sessionId: surface.sessionId,
    runId,
    agentPackageId: surface.agentPackageId,
    actorRef: surface.actorRef,
    payload: { proposalId, proposalType: readStringField(proposal, "kind") ?? "business_effect", proposal, requestedBridge: bridge.bridgeName }
  });
  return response?.status === "ok" && response.output !== undefined ? response.output as unknown as JsonObject : undefined;
}

async function findRunModelSurface(services: ControlPlaneServices, runId: string) {
  return (await services.storage.repositories.runModelSurfaces.list()).find((surface) => surface.runId === runId);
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
    const createdRun = await services.runs.create(body);
    const run = await ensureSessionRunWorkspaceView(services, createdRun);
    return reply.code(201).send(publicAgentRunView(run));
  } catch (error) {
    if (error instanceof AgentSessionNotFoundError) {
      return reply.code(404).send({ error: "session_not_found", sessionId: error.sessionId });
    }
    if (error instanceof AgentSessionArchivedError) {
      return reply.code(409).send({ error: error.code, message: error.messageText, sessionId: error.sessionId });
    }
    if (error instanceof AgentPackageNotFoundError) {
      return reply.code(404).send({ error: "agent_package_not_found", packageId: error.packageId });
    }
    if (error instanceof AgentPackageVersionMismatchError) {
      return reply.code(409).send({ error: "agent_package_version_mismatch", packageRef: error.packageRef, manifestVersion: error.manifestVersion });
    }
    if (error instanceof AgentResolutionError) {
      return reply.code(409).send({ error: error.code, details: error.details });
    }
    if (error instanceof ProductIntegrationDisabledError) {
      return reply.code(409).send({ error: "product_integration_disabled", productId: error.productId });
    }
    if (error instanceof IdempotencyConflictError) {
      return reply.code(409).send({ error: "idempotency_conflict", scope: error.scope, key: error.key });
    }
    if (error instanceof ProviderResolutionError) {
      return reply.code(409).send({ error: error.code, message: error.message, details: error.details });
    }
    if (error instanceof RunModelPolicyError) {
      return reply.code(409).send({ error: error.code, message: error.message, details: error.details });
    }
    throw error;
  }
}

async function ensureSessionRunWorkspaceView(services: ControlPlaneServices, run: AgentRunRecord): Promise<AgentRunRecord> {
  if (run.workspaceViewId !== undefined || run.projectId === undefined) return run;
  const [project, workspace] = await Promise.all([
    services.storage.repositories.projects.get(run.projectId),
    services.storage.repositories.workspaces.get(run.workspaceId)
  ]);
  if (project === undefined || workspace === undefined) return run;
  const view = await services.workspaces.createRunWorkspaceView({ project, workspace, runId: run.id });
  const updated: AgentRunRecord = { ...run, workspaceViewId: view.id, updatedAt: view.createdAt };
  await services.storage.repositories.agentRuns.upsert(updated);
  const nextSequence = Math.max(0, ...(await services.storage.repositories.traceEvents.list()).filter((event) => event.runId === run.id).map((event) => event.sequence)) + 1;
  await services.storage.repositories.traceEvents.create({
    id: `trace_${run.id}_${nextSequence.toString().padStart(4, "0")}`,
    runId: run.id,
    sequence: nextSequence,
    timestamp: view.createdAt,
    type: "run.workspace_view_created",
    actor: "system",
    payload: {
      sessionId: run.sessionId,
      projectId: run.projectId,
      productId: run.productId,
      workspaceId: run.workspaceId,
      actorUserId: run.actorUserId,
      packageId: run.packageRef.id,
      packageVersion: run.packageRef.version,
      workspaceViewId: view.id
    },
    redactionLevel: "partial"
  });
  return updated;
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
