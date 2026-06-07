import { createHash, randomUUID } from "node:crypto";
import type { AgentPackageBinding, AgentPackageManifest, AgentRunRecord, CreateProviderBindingRequest, CreateProjectRunRequest, JsonObject, PatchProviderBindingRequest, ProjectArtifactView, ProjectProviderBindingsResponse, ProjectRecord, ProviderBinding, WorkspaceRecord } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance, FastifyReply } from "fastify";
import { parseCreateProjectBody, parseCreateProjectRunBody, parseCreateProjectSessionBody, parsePatchProjectBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";
import { publicProjectRunView, publicProjectSessionView, publicProjectView } from "./public-project-view.js";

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

interface BindAgentPackageRequest {
  readonly packageId: string;
  readonly versionRange?: string;
  readonly enabled?: boolean;
  readonly defaultFor?: readonly string[];
  readonly policyOverride?: JsonObject;
}

export function registerProjectHttpRoutes({ app, services }: RegisterProjectHttpRoutesInput): void {
  app.get("/waggle/v1/projects", async (request, reply) => {
    const url = new URL(request.url, "http://waggle.local");
    if (url.searchParams.has("sourceType") || url.searchParams.has("rootPath") || url.searchParams.has("rootUri")) {
      return reply.code(400).send({ error: "project_source_filter_removed" });
    }
    const projects = await services.projects.list();
    return {
      projects: await Promise.all(projects.map(async (project) => publicProjectView(project, await defaultWorkspaceForProject(services, project))))
    };
  });

  app.post("/waggle/v1/projects", async (request, reply) => {
    const body = parseCreateProjectBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_request" });
    }
    if (await services.projects.findByExternalRef(body) !== undefined) {
      return reply.code(409).send({ error: "project_external_ref_conflict", externalRef: body.external?.externalRef ?? body.externalRef });
    }
    const created = await services.projects.create(body);
    const resolved = await services.workspaces.resolveProjectWorkspace({ projectId: created.project.id, purpose: "run" });
    return reply.code(201).send({ project: publicProjectView(resolved.project, resolved.workspace) });
  });

  app.post("/waggle/v1/projects:upsert", async (request, reply) => {
    const body = parseCreateProjectBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_request" });
    }
    const result = await services.projects.upsert(body);
    const resolved = await services.workspaces.resolveProjectWorkspace({ projectId: result.project.id, purpose: "run" });
    return reply.code(result.status === "created" ? 201 : 200).send({ project: publicProjectView(resolved.project, resolved.workspace), status: result.status });
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const workspace = project.defaultWorkspaceId === undefined ? undefined : await services.storage.repositories.workspaces.get(project.defaultWorkspaceId);
    return { project: publicProjectView(project, workspace) };
  });

  app.patch<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId", async (request, reply) => {
    const body = parsePatchProjectBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_patch_request" });
    }
    const project = await services.projects.patch(request.params.projectId, body);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const workspace = project.defaultWorkspaceId === undefined ? undefined : await services.storage.repositories.workspaces.get(project.defaultWorkspaceId);
    return { project: publicProjectView(project, workspace) };
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/archive", async (request, reply) => {
    const project = await services.projects.archive(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const workspace = project.defaultWorkspaceId === undefined ? undefined : await services.storage.repositories.workspaces.get(project.defaultWorkspaceId);
    return { project: publicProjectView(project, workspace) };
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/doctor", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const workspace = project.defaultWorkspaceId === undefined ? undefined : await services.storage.repositories.workspaces.get(project.defaultWorkspaceId);
    const runs = (await services.storage.repositories.agentRuns.list()).filter((run) => run.projectId === project.id);
    const sessions = (await services.storage.repositories.agentSessions.list()).filter((session) => session.projectId === project.id);
    const bindings = (await services.storage.repositories.projectAgentPackageBindings.list()).filter((binding) => binding.projectId === project.id && binding.enabled);
    const checks: JsonObject[] = [
      { code: "WAGGLE_PROJECT_FOUND", level: "ok", message: "Project is available." },
      workspace === undefined
        ? { code: "WAGGLE_PROJECT_WORKSPACE_MISSING", level: "warning", message: "Project default workspace has not been resolved yet.", suggestion: "Create a run or call projects:upsert to resolve the internal project_home Workspace." }
        : { code: "WAGGLE_PROJECT_WORKSPACE_READY", level: "ok", message: "Project has an internal workspace.", workspaceId: workspace.id }
    ];
    return {
      status: workspace === undefined ? "warning" : "ok",
      project: publicProjectView(project, workspace),
      ...(workspace === undefined ? {} : { workspace: { workspaceId: workspace.id, role: workspace.role, backend: workspace.backend, status: workspace.status, accessMode: workspace.accessMode } }),
      counts: { sessions: sessions.length, runs: runs.length, enabledAgentPackageBindings: bindings.length },
      checks
    };
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/agent-packages", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const [packages, bindings] = await Promise.all([
      services.storage.repositories.agentPackages.list(),
      services.storage.repositories.projectAgentPackageBindings.list()
    ]);
    const projectBindings = bindings.filter((binding) => binding.projectId === project.id && binding.enabled);
    const allowedPackageIds = new Set(project.policy.allowedAgentPackages ?? projectBindings.map((binding) => binding.packageId));
    const visiblePackages = allowedPackageIds.size === 0 ? packages : packages.filter((manifest) => allowedPackageIds.has(manifest.packageId));
    return { projectId: project.id, packages: visiblePackages, bindings: projectBindings };
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/agent-packages", async (request, reply) => {
    const body = parseBindAgentPackageBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_agent_package_binding_request" });
    }
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const manifest = await services.agentPackages.getPackage(body.packageId);
    if (manifest === undefined) {
      return reply.code(404).send({ error: "agent_package_not_found", packageId: body.packageId });
    }
    const now = new Date().toISOString();
    const bindingId = projectAgentPackageBindingId(project.id, body.packageId);
    const existing = await services.storage.repositories.projectAgentPackageBindings.get(bindingId);
    const binding: AgentPackageBinding = {
      id: bindingId,
      projectId: project.id,
      packageId: manifest.packageId,
      enabled: body.enabled ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      ...(body.versionRange === undefined ? {} : { versionRange: body.versionRange }),
      ...(body.defaultFor === undefined ? {} : { defaultFor: body.defaultFor }),
      ...(body.policyOverride === undefined ? {} : { policyOverride: body.policyOverride })
    };
    await services.storage.repositories.projectAgentPackageBindings.upsert(binding);
    return reply.code(existing === undefined ? 201 : 200).send({ projectId: project.id, binding });
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/providers", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const providerBindings = (await services.storage.repositories.providerBindings.list()).filter((binding) => binding.projectId === project.id);
    return { projectId: project.id, providerBindings } satisfies ProjectProviderBindingsResponse;
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/providers", async (request, reply) => {
    const body = parseCreateProviderBindingBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_provider_binding_request" });
    }
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const installation = await services.storage.repositories.providerInstallations.get(body.providerInstallationId);
    if (installation === undefined) {
      return reply.code(404).send({ error: "provider_installation_not_found", installationId: body.providerInstallationId });
    }
    if (installation.status !== "active") {
      return reply.code(409).send({ error: "provider_installation_not_active", installationId: installation.id, status: installation.status });
    }
    const id = providerBindingId(project.id, installation.id);
    const existing = await services.storage.repositories.providerBindings.get(id);
    const binding: ProviderBinding = {
      id,
      projectId: project.id,
      providerInstallationId: installation.id,
      enabledCapabilities: body.enabledCapabilities,
      status: "active",
      ...(body.agentPackageIds === undefined ? {} : { agentPackageIds: body.agentPackageIds }),
      ...(body.policyOverrides === undefined ? {} : { policyOverrides: body.policyOverrides })
    };
    await services.storage.repositories.providerBindings.upsert(binding);
    return reply.code(existing === undefined ? 201 : 200).send(binding);
  });

  app.patch<{ Params: ProjectParams & { readonly bindingId: string } }>("/waggle/v1/projects/:projectId/providers/:bindingId", async (request, reply) => {
    const body = parsePatchProviderBindingBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_provider_binding_patch_request" });
    }
    const existing = await services.storage.repositories.providerBindings.get(request.params.bindingId);
    if (existing === undefined || existing.projectId !== request.params.projectId) {
      return reply.code(404).send({ error: "provider_binding_not_found", bindingId: request.params.bindingId, projectId: request.params.projectId });
    }
    if (body.status === "active") {
      const installation = await services.storage.repositories.providerInstallations.get(existing.providerInstallationId);
      if (installation === undefined) {
        return reply.code(404).send({ error: "provider_installation_not_found", installationId: existing.providerInstallationId });
      }
      if (installation.status !== "active") {
        return reply.code(409).send({ error: "provider_installation_not_active", installationId: installation.id, status: installation.status });
      }
    }
    const updated: ProviderBinding = {
      ...existing,
      ...(body.enabledCapabilities === undefined ? {} : { enabledCapabilities: body.enabledCapabilities }),
      ...(body.agentPackageIds === undefined ? {} : { agentPackageIds: body.agentPackageIds }),
      ...(body.policyOverrides === undefined ? {} : { policyOverrides: body.policyOverrides }),
      ...(body.status === undefined ? {} : { status: body.status })
    };
    await services.storage.repositories.providerBindings.upsert(updated);
    return updated;
  });

  app.post<{ Params: ProjectParams & { readonly bindingId: string } }>("/waggle/v1/projects/:projectId/providers/:bindingId/disable", async (request, reply) => {
    const existing = await services.storage.repositories.providerBindings.get(request.params.bindingId);
    if (existing === undefined || existing.projectId !== request.params.projectId) {
      return reply.code(404).send({ error: "provider_binding_not_found", bindingId: request.params.bindingId, projectId: request.params.projectId });
    }
    const updated: ProviderBinding = { ...existing, status: "disabled" };
    await services.storage.repositories.providerBindings.upsert(updated);
    return updated;
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/artifacts", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    return { projectId: project.id, artifacts: await listProjectArtifacts(services, project.id) };
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/runs", async (request, reply) => {
    const body = parseCreateProjectRunBody(request.body, request.params.projectId);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_run_request" });
    }
    return createProjectRunResponse(services, body, reply);
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/sessions", async (request, reply) => {
    const body = parseCreateProjectSessionBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_session_request" });
    }
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const manifest = await services.agentPackages.getPackage(body.agentPackageId);
    if (manifest === undefined) {
      return reply.code(404).send({ error: "agent_package_not_found", packageId: body.agentPackageId });
    }
    if (body.agentPackageVersion !== undefined && manifest.version !== body.agentPackageVersion) {
      return reply.code(409).send({ error: "agent_package_version_mismatch", packageId: body.agentPackageId, requestedVersion: body.agentPackageVersion, manifestVersion: manifest.version });
    }
    const { project: resolvedProject, workspace } = await services.workspaces.resolveProjectWorkspace({ projectId: project.id, purpose: "run" });
    const session = await services.sessions.create({
      ...(body.id === undefined ? {} : { id: body.id }),
      projectId: resolvedProject.id,
      productId: manifest.productId,
      productSessionId: resolvedProject.id,
      workspaceId: workspace.id,
      actorUserId: body.actorRef,
      packageRef: { id: manifest.packageId, version: manifest.version },
      metadata: { projectSession: true, ...(body.metadata ?? {}) }
    });
    return reply.code(201).send({ session: publicProjectSessionView(session) });
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/sessions", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const sessions = (await services.storage.repositories.agentSessions.list())
      .filter((session) => session.projectId === project.id)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      .map((session) => publicProjectSessionView(session));
    return { projectId: project.id, sessions };
  });

  app.get<{ Params: ProjectParams & { readonly sessionId: string } }>("/waggle/v1/projects/:projectId/sessions/:sessionId", async (request, reply) => {
    const session = await services.sessions.get(request.params.sessionId);
    if (session === undefined || session.projectId !== request.params.projectId) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId, projectId: request.params.projectId });
    }
    return { session: publicProjectSessionView(session) };
  });

  app.post<{ Params: ProjectParams & { readonly sessionId: string } }>("/waggle/v1/projects/:projectId/sessions/:sessionId/close", async (request, reply) => {
    const session = await services.sessions.get(request.params.sessionId);
    if (session === undefined || session.projectId !== request.params.projectId) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId, projectId: request.params.projectId });
    }
    const closed = await services.sessions.close(request.params.sessionId);
    if (closed === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId, projectId: request.params.projectId });
    }
    return { session: publicProjectSessionView(closed) };
  });

  app.post("/waggle/v1/runs", async (request, reply) => {
    const body = parseCreateProjectRunBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_run_request" });
    }
    return createProjectRunResponse(services, body, reply);
  });

  app.get<{ Params: ProjectParams }>("/waggle/internal/v1/projects/:projectId/workspaces", async (request, reply) => {
    return projectWorkspacesDebugResponse(services, request.params.projectId, reply);
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/dev/projects/:projectId/workspace", async (request, reply) => {
    return projectWorkspacesDebugResponse(services, request.params.projectId, reply);
  });

  app.get<{ Params: WorkspaceParams }>("/waggle/internal/v1/workspaces/:workspaceId", async (request, reply) => {
    const workspace = await services.storage.repositories.workspaces.get(request.params.workspaceId);
    if (workspace === undefined) {
      return reply.code(404).send({ error: "workspace_not_found", workspaceId: request.params.workspaceId });
    }
    return { workspace };
  });

  app.get<{ Params: RunParams }>("/waggle/internal/v1/runs/:runId/workspace-view", async (request, reply) => {
    return runWorkspaceViewDebugResponse(services, request.params.runId, reply);
  });

  app.get<{ Params: RunParams }>("/waggle/v1/dev/runs/:runId/workspace-view", async (request, reply) => {
    return runWorkspaceViewDebugResponse(services, request.params.runId, reply);
  });

  app.get<{ Params: RunParams }>("/waggle/v1/dev/runs/:runId/workspace-operations", async (request, reply) => {
    const run = await services.runs.get(request.params.runId);
    if (run === undefined) {
      return reply.code(404).send({ error: "run_not_found", runId: request.params.runId });
    }
    return { runId: request.params.runId, operations: await services.runEvidence.listWorkspaceFileOperations(request.params.runId), diff: await services.runEvidence.getWorkspaceDiffSummary(request.params.runId) };
  });
}

async function listProjectArtifacts(services: ControlPlaneServices, projectId: string): Promise<readonly ProjectArtifactView[]> {
  const [operations, runs] = await Promise.all([
    services.storage.repositories.workspaceFileOperations.list(),
    services.storage.repositories.agentRuns.list()
  ]);
  const runsById = new Map(runs.map((run) => [run.id, run]));
  return operations
    .filter((operation) => operation.projectId === projectId && operation.operation === "artifact" && operation.decision === "allow" && operation.path !== undefined)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .map((operation) => {
      const run = runsById.get(operation.runId);
      return {
        artifactId: `artifact_${operation.toolCallId}`,
        projectId: operation.projectId,
        runId: operation.runId,
        toolCallId: operation.toolCallId,
        path: operation.path ?? "artifact",
        ...(run === undefined ? {} : { packageRef: run.packageRef }),
        ...(operation.afterHash === undefined ? {} : { contentHash: operation.afterHash }),
        createdAt: operation.createdAt
      };
    });
}

async function projectWorkspacesDebugResponse(services: ControlPlaneServices, projectId: string, reply: FastifyReply): Promise<unknown> {
  const project = await services.projects.get(projectId);
  if (project === undefined) {
    return reply.code(404).send({ error: "project_not_found", projectId });
  }
  const workspaces = (await services.storage.repositories.workspaces.list()).filter((workspace) => workspace.projectId === project.id);
  return { projectId: project.id, workspaces };
}

async function runWorkspaceViewDebugResponse(services: ControlPlaneServices, runId: string, reply: FastifyReply): Promise<unknown> {
  const run = await services.runs.get(runId);
  if (run === undefined) {
    return reply.code(404).send({ error: "run_not_found", runId });
  }
  const view = run.workspaceViewId === undefined ? undefined : await services.storage.repositories.runWorkspaceViews.get(run.workspaceViewId);
  if (view === undefined) {
    return reply.code(404).send({ error: "workspace_view_not_found", runId });
  }
  return { workspaceView: view };
}

async function defaultWorkspaceForProject(services: ControlPlaneServices, project: ProjectRecord): Promise<WorkspaceRecord | undefined> {
  return project.defaultWorkspaceId === undefined ? undefined : services.storage.repositories.workspaces.get(project.defaultWorkspaceId);
}

function parseBindAgentPackageBody(value: unknown): BindAgentPackageRequest | undefined {
  if (!isRecord(value) || typeof value.packageId !== "string" || value.packageId.length === 0) return undefined;
  const versionRange = typeof value.versionRange === "string" && value.versionRange.length > 0 ? value.versionRange : undefined;
  const enabled = typeof value.enabled === "boolean" ? value.enabled : undefined;
  const defaultFor = Array.isArray(value.defaultFor) && value.defaultFor.every((item) => typeof item === "string") ? value.defaultFor : undefined;
  const policyOverride = isRecord(value.policyOverride) ? value.policyOverride : undefined;
  return { packageId: value.packageId, ...(versionRange === undefined ? {} : { versionRange }), ...(enabled === undefined ? {} : { enabled }), ...(defaultFor === undefined ? {} : { defaultFor }), ...(policyOverride === undefined ? {} : { policyOverride }) };
}

function parseCreateProviderBindingBody(value: unknown): CreateProviderBindingRequest | undefined {
  if (!isRecord(value)) return undefined;
  const providerInstallationId = readNonEmptyString(value.providerInstallationId);
  const enabledCapabilities = readStringArray(value.enabledCapabilities);
  if (providerInstallationId === undefined || enabledCapabilities === undefined || enabledCapabilities.length === 0) return undefined;
  const agentPackageIds = readStringArray(value.agentPackageIds);
  const policyOverrides = isRecord(value.policyOverrides) ? value.policyOverrides : undefined;
  return { providerInstallationId, enabledCapabilities, ...(agentPackageIds === undefined ? {} : { agentPackageIds }), ...(policyOverrides === undefined ? {} : { policyOverrides }) };
}

function parsePatchProviderBindingBody(value: unknown): PatchProviderBindingRequest | undefined {
  if (!isRecord(value)) return undefined;
  const enabledCapabilities = readStringArray(value.enabledCapabilities);
  const agentPackageIds = readStringArray(value.agentPackageIds);
  const policyOverrides = isRecord(value.policyOverrides) ? value.policyOverrides : undefined;
  const status = value.status === "active" || value.status === "disabled" ? value.status : undefined;
  const patch: PatchProviderBindingRequest = {
    ...(enabledCapabilities === undefined ? {} : { enabledCapabilities }),
    ...(agentPackageIds === undefined ? {} : { agentPackageIds }),
    ...(policyOverrides === undefined ? {} : { policyOverrides }),
    ...(status === undefined ? {} : { status })
  };
  return Object.keys(patch).length === 0 ? undefined : patch;
}

function projectAgentPackageBindingId(projectId: string, packageId: string): string {
  return `pab_${createHash("sha256").update(`${projectId}:${packageId}`).digest("hex").slice(0, 24)}`;
}

function providerBindingId(projectId: string, providerInstallationId: string): string {
  return `pb_${createHash("sha256").update(`${projectId}:${providerInstallationId}`).digest("hex").slice(0, 24)}`;
}

function readNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readStringArray(value: unknown): readonly string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.length > 0) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
      return reply.code(201).send(publicProjectRunView(idempotent.run, resolvedProject, workspaceView));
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

  return reply.code(201).send(publicProjectRunView(run, resolvedProject, workspaceView));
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
  if (request.projectId !== undefined) return services.projects.get(request.projectId);
  if (request.project === undefined) return undefined;
  return (await services.projects.upsert(request.project)).project;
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
    productSessionId: input.project.id,
    workspaceId: input.workspace.id,
    actorUserId: input.request.actorRef,
    packageRef: { id: input.manifest.packageId, version: input.manifest.version },
    metadata
  });
}

function stableIdSuffix(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}
