import { createHash, randomUUID } from "node:crypto";
import type { AgentPackageManifest, AgentRunRecord, CreateProjectRunRequest, JsonObject, ProjectRecord, WorkspaceRecord } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance, FastifyReply } from "fastify";
import { parseCreateProjectBody, parseCreateProjectRunBody, parseUpsertProjectBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterProjectHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface ProjectParams {
  readonly projectId: string;
}

interface WorkspaceParams {
  readonly workspaceId: string;
}

interface RunParams {
  readonly runId: string;
}

export function registerProjectHttpRoutes({ app, services }: RegisterProjectHttpRoutesInput): void {
  app.post("/waggle/v1/projects", async (request, reply) => {
    const body = parseCreateProjectBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_request" });
    }
    const created = await services.projects.create(body);
    const resolved = await services.workspaces.resolveProjectWorkspace({ projectId: created.project.id, purpose: "run" });
    return reply.code(201).send({ project: publicProject(resolved.project) });
  });

  app.post("/waggle/v1/projects:upsert", async (request, reply) => {
    const body = parseUpsertProjectBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_upsert_request" });
    }
    const upserted = await services.projects.upsertByExternalRef(body);
    const resolved = await services.workspaces.resolveProjectWorkspace({ projectId: upserted.project.id, purpose: "run" });
    return reply.code(upserted.status === "found" ? 200 : 201).send({ project: publicProject(resolved.project) });
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    return { project: publicProject(project) };
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/runs", async (request, reply) => {
    const body = parseCreateProjectRunBody(request.body, request.params.projectId);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_run_request" });
    }
    return createProjectRunResponse(services, body, reply);
  });

  app.post("/waggle/v1/runs", async (request, reply) => {
    const body = parseCreateProjectRunBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_run_request" });
    }
    return createProjectRunResponse(services, body, reply);
  });

  app.get<{ Params: ProjectParams }>("/waggle/internal/v1/projects/:projectId/workspaces", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const workspaces = (await services.storage.repositories.workspaces.list()).filter((workspace) => workspace.projectId === project.id);
    return { projectId: project.id, workspaces };
  });

  app.get<{ Params: WorkspaceParams }>("/waggle/internal/v1/workspaces/:workspaceId", async (request, reply) => {
    const workspace = await services.storage.repositories.workspaces.get(request.params.workspaceId);
    if (workspace === undefined) {
      return reply.code(404).send({ error: "workspace_not_found", workspaceId: request.params.workspaceId });
    }
    return { workspace };
  });

  app.get<{ Params: RunParams }>("/waggle/internal/v1/runs/:runId/workspace-view", async (request, reply) => {
    const run = await services.runs.get(request.params.runId);
    if (run === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    const view = run.workspaceViewId === undefined ? undefined : await services.storage.repositories.runWorkspaceViews.get(run.workspaceViewId);
    if (view === undefined) {
      return reply.code(404).send({ error: "workspace_view_not_found", runId: request.params.runId });
    }
    return { workspaceView: view };
  });
}

async function createProjectRunResponse(services: ControlPlaneServices, request: CreateProjectRunRequest, reply: FastifyReply): Promise<unknown> {
  const project = await resolveProjectForRun(services, request);
  if (project === undefined) {
    return reply.code(404).send({ error: "project_not_found" });
  }

  const manifest = await services.agentPackages.getPackage(request.agentPackageId);
  if (manifest === undefined) {
    return reply.code(404).send({ error: "agent_package_not_found", packageId: request.agentPackageId });
  }
  if (project.policy.allowedAgentPackages !== undefined && !project.policy.allowedAgentPackages.includes(manifest.packageId)) {
    return reply.code(403).send({ error: "agent_package_not_allowed_for_project", projectId: project.id, packageId: manifest.packageId });
  }

  const { project: resolvedProject, workspace } = await services.workspaces.resolveProjectWorkspace({ projectId: project.id, purpose: "run" });
  const session = await resolveOrCreateProjectSession({ services, project: resolvedProject, workspace, manifest, request });
  const idempotencySuffix = request.idempotencyKey === undefined ? undefined : stableIdSuffix(`${session.id}:${request.idempotencyKey}`);
  const runId = idempotencySuffix === undefined ? `run_${randomUUID()}` : `run_${idempotencySuffix}`;
  const workspaceViewId = idempotencySuffix === undefined ? undefined : `rwv_${idempotencySuffix}`;
  const inputRef = idempotencySuffix === undefined ? `input_ref_${runId}` : `input_ref_${idempotencySuffix}`;

  if (request.idempotencyKey !== undefined && workspaceViewId !== undefined) {
    const idempotent = await resolveIdempotentProjectRun({ services, sessionId: session.id, idempotencyKey: request.idempotencyKey, workspaceId: workspace.id, workspaceViewId, actorUserId: request.actorRef, inputRef, input: request.input });
    if (idempotent?.status === "conflict") {
      return reply.code(409).send({ error: "idempotency_conflict", scope: "create_run", idempotencyKey: request.idempotencyKey });
    }
    if (idempotent?.run !== undefined) {
      const existingView = idempotent.run.workspaceViewId === undefined ? undefined : await services.storage.repositories.runWorkspaceViews.get(idempotent.run.workspaceViewId);
      const workspaceView = existingView ?? await services.workspaces.createRunWorkspaceView({ id: workspaceViewId, project: resolvedProject, workspace, runId: idempotent.run.id });
      return reply.code(201).send({ ...idempotent.run, project: publicProject(resolvedProject), workspaceView });
    }
  }

  const workspaceView = await services.workspaces.createRunWorkspaceView({
    ...(workspaceViewId === undefined ? {} : { id: workspaceViewId }),
    project: resolvedProject,
    workspace,
    runId
  });
  const run = await services.runs.create({
    id: runId,
    sessionId: session.id,
    projectId: resolvedProject.id,
    workspaceId: workspace.id,
    actorUserId: request.actorRef,
    input: request.input,
    inputRef,
    workspaceViewId: workspaceView.id,
    ...(request.idempotencyKey === undefined ? {} : { idempotencyKey: request.idempotencyKey })
  });

  return reply.code(201).send({ ...run, project: publicProject(resolvedProject), workspaceView });
}

async function resolveIdempotentProjectRun(input: { readonly services: ControlPlaneServices; readonly sessionId: string; readonly idempotencyKey: string; readonly workspaceId: string; readonly workspaceViewId: string; readonly actorUserId: string; readonly inputRef: string; readonly input: JsonObject }): Promise<{ readonly status: "conflict" } | { readonly status: "found"; readonly run?: AgentRunRecord } | undefined> {
  const record = await input.services.storage.repositories.idempotencyKeys.get(`create_run:${input.sessionId}:${input.idempotencyKey}`);
  if (record === undefined) {
    return undefined;
  }
  const requestHash = stableHash({
    sessionId: input.sessionId,
    productId: "",
    workspaceId: input.workspaceId,
    workspaceViewId: input.workspaceViewId,
    actorUserId: input.actorUserId,
    inputRef: input.inputRef,
    input: input.input,
    contextPatch: {},
    model: {}
  });
  if (record.requestHash !== requestHash) {
    return { status: "conflict" };
  }
  if (record.resultRef === undefined) {
    return { status: "found" };
  }
  const run = await input.services.runs.get(record.resultRef);
  return run === undefined ? { status: "found" } : { status: "found", run };
}

async function resolveProjectForRun(services: ControlPlaneServices, request: CreateProjectRunRequest): Promise<ProjectRecord | undefined> {
  if (request.projectId !== undefined) {
    return services.projects.get(request.projectId);
  }
  if (request.project === undefined) {
    return undefined;
  }
  if (request.project.externalRef !== undefined) {
    const upserted = await services.projects.upsertByExternalRef({
      externalRef: request.project.externalRef,
      displayName: request.project.displayName ?? request.project.externalRef,
      kind: request.project.kind ?? "managed_project",
      external: {
        ...(request.project.external ?? {}),
        externalRef: request.project.externalRef
      }
    });
    return upserted.project;
  }
  if (request.project.displayName === undefined) {
    return undefined;
  }
  const created = await services.projects.create({
    displayName: request.project.displayName,
    kind: request.project.kind ?? "generic_project",
    ...(request.project.external === undefined ? {} : { external: request.project.external })
  });
  return created.project;
}

async function resolveOrCreateProjectSession(input: { readonly services: ControlPlaneServices; readonly project: ProjectRecord; readonly workspace: WorkspaceRecord; readonly manifest: AgentPackageManifest; readonly request: CreateProjectRunRequest }) {
  const sessions = await input.services.storage.repositories.agentSessions.list();
  const existing = sessions.find((session) => session.projectId === input.project.id && session.workspaceId === input.workspace.id && session.actorUserId === input.request.actorRef && session.packageRef.id === input.manifest.packageId && session.packageRef.version === input.manifest.version && session.status === "active");
  if (existing !== undefined) {
    return existing;
  }

  const metadata: JsonObject = {
    projectRunSession: true,
    projectId: input.project.id,
    ...(input.request.external === undefined ? {} : { external: input.request.external })
  };
  return input.services.sessions.create({
    projectId: input.project.id,
    productId: input.manifest.productId,
    productSessionId: input.project.external?.externalRef ?? input.project.id,
    workspaceId: input.workspace.id,
    actorUserId: input.request.actorRef,
    packageRef: { id: input.manifest.packageId, version: input.manifest.version },
    metadata
  });
}

function publicProject(project: ProjectRecord): ProjectRecord {
  return project;
}

function stableIdSuffix(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}
