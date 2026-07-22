import { createHash, randomUUID } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { AgentSessionArchivedError, normalizeFilesystemDriver, ProviderResolutionError, RequiredCapabilityMissingError, RunModelPolicyError } from "@crewbeelab/waggle-core";
import { builtinCapabilityDefinitions } from "@crewbeelab/waggle-protocol";
import type { AgentDefinition, AgentPackageBinding, AgentPackageManifest, AgentRunRecord, AgentSessionRecord, CreateProjectCapabilityBindingRequest, CreateProjectRequest, CreateProjectRunRequest, FileSystemBinding, PatchProjectCapabilityBindingRequest, ProjectRecord, ProjectTemplatePreviewRequest, WorkspaceRecord, JsonObject } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance, FastifyReply } from "fastify";
import { parseCreateProjectBody, parseCreateProjectRunBody, parseCreateProjectSessionBody, parsePatchProjectBody } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";
import { publicProjectRunView, publicProjectSessionLatestRunSummary, publicProjectSessionView, publicProjectView } from "./public-project-view.js";

interface RegisterProjectHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface ProjectParams {
  readonly projectId: string;
}

interface ProjectFilesQuery {
  readonly actorRef?: string;
  readonly path?: string;
  readonly depth?: string;
  readonly limit?: string;
  readonly cursor?: string;
  readonly startLine?: string;
  readonly endLine?: string;
  readonly maxBytes?: string;
}

interface ProjectArtifactsQuery {
  readonly actorRef?: string;
  readonly limit?: string;
  readonly cursor?: string;
}

interface ProjectArtifactParams extends ProjectParams {
  readonly artifactId: string;
}

interface ProjectArtifactContentQuery {
  readonly actorRef?: string;
  readonly purpose?: string;
  readonly offset?: string;
  readonly maxBytes?: string;
}

interface WorkspaceParams {
  readonly workspaceId: string;
}

interface RunParams {
  readonly runId: string;
}

const WAGGLE_DEFAULT_AGENT_PACKAGE_ID = "waggle.default-assistant";

interface BindAgentPackageRequest {
  readonly packageId: string;
  readonly versionRange?: string;
  readonly enabled?: boolean;
  readonly defaultFor?: readonly string[];
  readonly defaultAgentId?: string;
  readonly policyOverride?: JsonObject;
}

export function registerProjectHttpRoutes({ app, services }: RegisterProjectHttpRoutesInput): void {
  app.get("/waggle/v1/project-templates", async () => ({ templates: services.projects.templates() }));

  app.get<{ Params: { readonly templateId: string } }>("/waggle/v1/project-templates/:templateId", async (request, reply) => {
    const template = services.projects.template(request.params.templateId);
    if (template === undefined) return reply.code(404).send({ error: "project_template_not_found", templateId: request.params.templateId });
    return template;
  });

  app.post<{ Params: { readonly templateId: string } }>("/waggle/v1/project-templates/:templateId/preview", async (request, reply) => {
    const body = parseProjectTemplatePreviewBody(request.body);
    if (body === undefined) return reply.code(400).send({ error: "invalid_project_template_preview_request" });
    const preview = services.projects.previewTemplate(request.params.templateId, body);
    if (preview === undefined) return reply.code(404).send({ error: "project_template_not_found", templateId: request.params.templateId });
    return preview;
  });

  app.get("/waggle/v1/capabilities", async () => ({ capabilities: builtinCapabilityDefinitions }));

  app.get<{ Params: { readonly providerId: string } }>("/waggle/v1/capabilities/:providerId", async (request, reply) => {
    const capability = builtinCapabilityDefinitions.find((definition) => definition.providerId === request.params.providerId);
    if (capability === undefined) return reply.code(404).send({ error: "capability_provider_not_found", providerId: request.params.providerId });
    return { capability };
  });

  app.post("/waggle/v1/capabilities/validate", async (request, reply) => {
    const body = parseCapabilityBindingBody(request.body);
    if (body === undefined) return reply.code(400).send({ valid: false, error: "invalid_capability_binding_request" });
    return { valid: true, binding: body, knownProvider: builtinCapabilityDefinitions.some((definition) => definition.providerId === body.providerId) };
  });

  app.get("/waggle/v1/projects", async (request, reply) => {
    const url = new URL(request.url, "http://waggle.local");
    if (url.searchParams.has("sourceType") || url.searchParams.has("rootPath") || url.searchParams.has("rootUri")) {
      return reply.code(400).send({ error: "project_source_filter_removed" });
    }
    const [projects, filesystemBindings] = await Promise.all([
      services.projects.list(),
      services.projects.listActiveFilesystemBindings()
    ]);
    const filesystemByProjectId = new Map(filesystemBindings.map((binding) => [binding.projectId, binding]));
    return {
      projects: projects.map((project) => publicProjectView(project, filesystemByProjectId.get(project.id)))
    };
  });

  app.post("/waggle/v1/projects", async (request, reply) => {
    const body = parseCreateProjectBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_request" });
    }
    const filesystemVerification = body.filesystem === undefined ? undefined : await verifyFilesystemConfig(body.filesystem);
    if (filesystemVerification?.status === "failed") return reply.code(400).send({ error: "filesystem_binding_verify_failed", verification: filesystemVerification });
    if (await services.projects.findByExternalRef(body) !== undefined) {
      return reply.code(409).send({ error: "project_external_ref_conflict", externalRef: body.external?.externalRef ?? body.externalRef });
    }
    const created = await services.projects.create(body);
    const resolved = await services.workspaces.resolveProjectWorkspace({ projectId: created.project.id, purpose: "run" });
    const filesystemBinding = await services.projects.activeFilesystemBinding(resolved.project.id);
    return reply.code(201).send({ project: publicProjectView(resolved.project, filesystemBinding) });
  });

  app.post("/waggle/v1/projects:upsert", async (request, reply) => {
    const body = parseCreateProjectBody(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_project_request" });
    }
    const filesystemVerification = body.filesystem === undefined ? undefined : await verifyFilesystemConfig(body.filesystem);
    if (filesystemVerification?.status === "failed") return reply.code(400).send({ error: "filesystem_binding_verify_failed", verification: filesystemVerification });
    const result = await services.projects.upsert(body);
    const resolved = await services.workspaces.resolveProjectWorkspace({ projectId: result.project.id, purpose: "run" });
    const filesystemBinding = await services.projects.activeFilesystemBinding(resolved.project.id);
    return reply.code(result.status === "created" ? 201 : 200).send({ project: publicProjectView(resolved.project, filesystemBinding), status: result.status });
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const filesystemBinding = await services.projects.activeFilesystemBinding(project.id);
    return { project: publicProjectView(project, filesystemBinding) };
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
    const filesystemBinding = await services.projects.activeFilesystemBinding(project.id);
    return { project: publicProjectView(project, filesystemBinding) };
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/archive", async (request, reply) => {
    const project = await services.projects.archive(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const filesystemBinding = await services.projects.activeFilesystemBinding(project.id);
    return { project: publicProjectView(project, filesystemBinding) };
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/capabilities", async (request, reply) => {
    const bindings = await services.projects.listCapabilityBindings(request.params.projectId);
    if (bindings === undefined) return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    return { projectId: request.params.projectId, bindings };
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/capabilities", async (request, reply) => {
    const body = parseCapabilityBindingBody(request.body);
    if (body === undefined) return reply.code(400).send({ error: "invalid_project_capability_binding_request" });
    const binding = await services.projects.bindCapability(request.params.projectId, body);
    if (binding === undefined) return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    return reply.code(201).send({ projectId: request.params.projectId, binding });
  });

  app.patch<{ Params: ProjectParams & { readonly bindingId: string } }>("/waggle/v1/projects/:projectId/capabilities/:bindingId", async (request, reply) => {
    const body = parseCapabilityBindingPatchBody(request.body);
    if (body === undefined) return reply.code(400).send({ error: "invalid_project_capability_binding_patch_request" });
    const binding = await services.projects.patchCapabilityBinding(request.params.projectId, request.params.bindingId, body);
    if (binding === undefined) return reply.code(404).send({ error: "project_capability_binding_not_found", projectId: request.params.projectId, bindingId: request.params.bindingId });
    return { projectId: request.params.projectId, binding };
  });

  app.post<{ Params: ProjectParams & { readonly bindingId: string } }>("/waggle/v1/projects/:projectId/capabilities/:bindingId/disable", async (request, reply) => {
    const binding = await services.projects.disableCapabilityBinding(request.params.projectId, request.params.bindingId);
    if (binding === undefined) return reply.code(404).send({ error: "project_capability_binding_not_found", projectId: request.params.projectId, bindingId: request.params.bindingId });
    return { projectId: request.params.projectId, binding };
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/filesystem", async (request, reply) => {
    const binding = await services.projects.activeFilesystemBinding(request.params.projectId);
    if (binding === undefined) return reply.code(404).send({ error: "filesystem_binding_not_found", projectId: request.params.projectId });
    return { projectId: request.params.projectId, filesystem: binding };
  });

  app.get<{ Params: ProjectParams; Querystring: ProjectFilesQuery }>("/waggle/v1/projects/:projectId/files", async (request, reply) => {
    const actorRef = readNonEmptyString(request.query.actorRef);
    if (actorRef === undefined) return reply.code(400).send({ error: "actor_ref_required" });
    const depth = readQueryInteger(request.query.depth);
    const limit = readQueryInteger(request.query.limit);
    const result = await services.projectFiles.list({
      projectId: request.params.projectId,
      actorRef,
      ...(request.query.path === undefined ? {} : { path: request.query.path }),
      ...(depth === undefined ? {} : { depth }),
      ...(limit === undefined ? {} : { limit }),
      ...(request.query.cursor === undefined ? {} : { cursor: request.query.cursor })
    });
    return result.status === "ok" ? result.value : sendProjectFileError(result, reply);
  });

  app.get<{ Params: ProjectParams; Querystring: ProjectFilesQuery }>("/waggle/v1/projects/:projectId/files/content", async (request, reply) => {
    const actorRef = readNonEmptyString(request.query.actorRef);
    const filePath = readNonEmptyString(request.query.path);
    if (actorRef === undefined) return reply.code(400).send({ error: "actor_ref_required" });
    if (filePath === undefined) return reply.code(400).send({ error: "path_required" });
    const startLine = readQueryInteger(request.query.startLine);
    const endLine = readQueryInteger(request.query.endLine);
    const maxBytes = readQueryInteger(request.query.maxBytes);
    const result = await services.projectFiles.read({
      projectId: request.params.projectId,
      actorRef,
      path: filePath,
      ...(startLine === undefined ? {} : { startLine }),
      ...(endLine === undefined ? {} : { endLine }),
      ...(maxBytes === undefined ? {} : { maxBytes })
    });
    return result.status === "ok" ? result.value : sendProjectFileError(result, reply);
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/filesystem/bind", async (request, reply) => {
    const filesystem = parseProjectFilesystemBody(request.body);
    if (filesystem === undefined) return reply.code(400).send({ error: "invalid_filesystem_binding_request" });
    const verification = await verifyFilesystemConfig(filesystem);
    if (verification.status === "failed") return reply.code(400).send({ error: "filesystem_binding_verify_failed", verification });
    const binding = await services.projects.bindFilesystem(request.params.projectId, filesystem, verification.canonicalRoot);
    if (binding === undefined) return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    return reply.code(201).send({ projectId: request.params.projectId, filesystem: { ...binding, ...(verification.canonicalRoot === undefined ? {} : { canonicalRoot: verification.canonicalRoot }) }, verification });
  });

  app.post<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/filesystem/verify", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    const requested = parseProjectFilesystemBody(request.body);
    const binding = requested === undefined ? await services.projects.activeFilesystemBinding(project.id) : undefined;
    const filesystem = requested ?? (binding === undefined ? undefined : filesystemConfigFromBinding(binding));
    if (filesystem === undefined) return reply.code(404).send({ error: "filesystem_binding_not_found", projectId: project.id });
    const verification = await verifyFilesystemConfig(filesystem);
    return { projectId: project.id, verification, filesystem: binding };
  });

  app.get<{ Params: ProjectParams }>("/waggle/v1/projects/:projectId/doctor", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) {
      return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    }
    const workspace = project.defaultWorkspaceId === undefined ? undefined : await services.storage.repositories.workspaces.get(project.defaultWorkspaceId);
    const filesystemBinding = await services.projects.activeFilesystemBinding(project.id);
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
      project: publicProjectView(project, filesystemBinding),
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
      ...(body.defaultAgentId === undefined ? {} : { defaultAgentId: body.defaultAgentId }),
      ...(body.policyOverride === undefined ? {} : { policyOverride: body.policyOverride })
    };
    await services.storage.repositories.projectAgentPackageBindings.upsert(binding);
    return reply.code(existing === undefined ? 201 : 200).send({ projectId: project.id, binding });
  });

  app.get<{ Params: ProjectParams; Querystring: ProjectArtifactsQuery }>("/waggle/v1/projects/:projectId/artifacts", async (request, reply) => {
    const limit = readQueryInteger(request.query.limit);
    if (request.query.limit !== undefined && limit === undefined) return reply.code(400).send({ error: "invalid_artifact_request", reason: "limit_must_be_an_integer" });
    const result = await services.projectArtifacts.list({
      projectId: request.params.projectId,
      ...(request.query.actorRef === undefined ? {} : { actorRef: request.query.actorRef }),
      ...(limit === undefined ? {} : { limit }),
      ...(request.query.cursor === undefined ? {} : { cursor: request.query.cursor })
    });
    return result.status === "ok" ? result.value : sendProjectArtifactError(result, reply);
  });

  app.get<{ Params: ProjectArtifactParams; Querystring: ProjectArtifactContentQuery }>("/waggle/v1/projects/:projectId/artifacts/:artifactId/content", async (request, reply) => {
    const actorRef = readNonEmptyString(request.query.actorRef);
    if (actorRef === undefined) return reply.code(400).send({ error: "invalid_artifact_request", reason: "actor_ref_required" });
    const purpose = request.query.purpose ?? "preview";
    if (purpose !== "preview" && purpose !== "download") return reply.code(400).send({ error: "invalid_artifact_request", reason: "purpose_must_be_preview_or_download" });
    const offset = readQueryInteger(request.query.offset);
    const maxBytes = readQueryInteger(request.query.maxBytes);
    if (request.query.offset !== undefined && offset === undefined) return reply.code(400).send({ error: "invalid_artifact_request", reason: "offset_must_be_an_integer" });
    if (request.query.maxBytes !== undefined && maxBytes === undefined) return reply.code(400).send({ error: "invalid_artifact_request", reason: "max_bytes_must_be_an_integer" });
    const result = await services.projectArtifacts.read({
      projectId: request.params.projectId,
      artifactId: request.params.artifactId,
      actorRef,
      purpose,
      ...(offset === undefined ? {} : { offset }),
      ...(maxBytes === undefined ? {} : { maxBytes })
    });
    if (result.status === "error") return sendProjectArtifactError(result, reply);
    return reply
      .header("cache-control", "no-store")
      .header("content-security-policy", "default-src 'none'; sandbox")
      .header("x-content-type-options", "nosniff")
      .send(result.value);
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
    const includeArchived = new URL(request.url, "http://waggle.local").searchParams.get("includeArchived") === "true";
    const [sessionRecords, runs] = await Promise.all([
      services.storage.repositories.agentSessions.list(),
      services.storage.repositories.agentRuns.list()
    ]);
    const sessions = sessionRecords
      .filter((session) => session.projectId === project.id)
      .filter((session) => includeArchived || !isArchivedSessionStatus(session.status))
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const sessionIds = new Set(sessions.map((session) => session.id));
    const projectRuns = runs.filter((run) => sessionIds.has(run.sessionId));
    const traceEvents = await services.storage.repositories.traceEvents.query({ runIds: projectRuns.map((run) => run.id) });
    const views = sessions.map((session) => publicProjectSessionView(session, publicProjectSessionLatestRunSummary(session, projectRuns, traceEvents)));
    return { projectId: project.id, sessions: views };
  });

  app.get<{ Params: ProjectParams & { readonly sessionId: string } }>("/waggle/v1/projects/:projectId/sessions/:sessionId", async (request, reply) => {
    const session = await services.sessions.get(request.params.sessionId);
    if (session === undefined || session.projectId !== request.params.projectId) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId, projectId: request.params.projectId });
    }
    return { session: await publicProjectSessionViewWithLatestRun(services, session) };
  });

  app.post<{ Params: ProjectParams & { readonly sessionId: string } }>("/waggle/v1/projects/:projectId/sessions/:sessionId/archive", async (request, reply) => {
    const session = await services.sessions.get(request.params.sessionId);
    if (session === undefined || session.projectId !== request.params.projectId) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId, projectId: request.params.projectId });
    }
    const archived = await services.sessions.archive(request.params.sessionId);
    if (archived === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId, projectId: request.params.projectId });
    }
    return { session: await publicProjectSessionViewWithLatestRun(services, archived) };
  });

  app.post<{ Params: ProjectParams & { readonly sessionId: string } }>("/waggle/v1/projects/:projectId/sessions/:sessionId/close", async (request, reply) => {
    const session = await services.sessions.get(request.params.sessionId);
    if (session === undefined || session.projectId !== request.params.projectId) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId, projectId: request.params.projectId });
    }
    const archived = await services.sessions.archive(request.params.sessionId);
    if (archived === undefined) {
      return reply.code(404).send({ error: "session_not_found", sessionId: request.params.sessionId, projectId: request.params.projectId });
    }
    return { session: await publicProjectSessionViewWithLatestRun(services, archived) };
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

  app.get<{ Params: ProjectParams }>("/waggle/v1/dev/projects/:projectId/filesystem", async (request, reply) => {
    const project = await services.projects.get(request.params.projectId);
    if (project === undefined) return reply.code(404).send({ error: "project_not_found", projectId: request.params.projectId });
    const [bindings, workspaces] = await Promise.all([
      services.storage.repositories.filesystemBindings.list(),
      services.storage.repositories.workspaces.list()
    ]);
    return {
      projectId: project.id,
      filesystemBindings: bindings.filter((binding) => binding.projectId === project.id),
      workspaces: workspaces.filter((workspace) => workspace.projectId === project.id)
    };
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

async function publicProjectSessionViewWithLatestRun(services: ControlPlaneServices, session: AgentSessionRecord) {
  const runs = (await services.storage.repositories.agentRuns.list()).filter((run) => run.sessionId === session.id);
  const traceEvents = await services.storage.repositories.traceEvents.query({ runIds: runs.map((run) => run.id) });
  return publicProjectSessionView(session, publicProjectSessionLatestRunSummary(session, runs, traceEvents));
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

function parseBindAgentPackageBody(value: unknown): BindAgentPackageRequest | undefined {
  if (!isRecord(value) || typeof value.packageId !== "string" || value.packageId.length === 0) return undefined;
  const versionRange = typeof value.versionRange === "string" && value.versionRange.length > 0 ? value.versionRange : undefined;
  const enabled = typeof value.enabled === "boolean" ? value.enabled : undefined;
  const defaultFor = Array.isArray(value.defaultFor) && value.defaultFor.every((item) => typeof item === "string") ? value.defaultFor : undefined;
  const defaultAgentId = readNonEmptyString(value.defaultAgentId);
  const policyOverride = isRecord(value.policyOverride) ? value.policyOverride : undefined;
  return { packageId: value.packageId, ...(versionRange === undefined ? {} : { versionRange }), ...(enabled === undefined ? {} : { enabled }), ...(defaultFor === undefined ? {} : { defaultFor }), ...(defaultAgentId === undefined ? {} : { defaultAgentId }), ...(policyOverride === undefined ? {} : { policyOverride }) };
}

function parseProjectTemplatePreviewBody(value: unknown): ProjectTemplatePreviewRequest | undefined {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) return undefined;
  if ("kind" in value || "source" in value || "projectType" in value || "workspace" in value) return undefined;
  const displayName = readNonEmptyString(value.displayName);
  const filesystem = parseProjectFilesystemBody(value.filesystem);
  if ("filesystem" in value && filesystem === undefined) return undefined;
  const capabilityBindings = parseCapabilityBindingInputs(value.capabilityBindings);
  if ("capabilityBindings" in value && capabilityBindings === undefined) return undefined;
  return {
    ...(displayName === undefined ? {} : { displayName }),
    ...(isRecord(value.metadata) ? { metadata: value.metadata } : {}),
    ...(filesystem === undefined ? {} : { filesystem }),
    ...(isRecord(value.policy) ? { policy: value.policy } : {}),
    ...(capabilityBindings === undefined ? {} : { capabilityBindings })
  };
}

function parseCapabilityBindingBody(value: unknown): CreateProjectCapabilityBindingRequest | undefined {
  if (!isRecord(value)) return undefined;
  const providerId = readNonEmptyString(value.providerId);
  const providerInstallationId = readNonEmptyString(value.providerInstallationId);
  const capabilities = readStringArray(value.capabilities)?.filter((capability) => capability.length > 0);
  if (providerId === undefined || capabilities === undefined || capabilities.length === 0) return undefined;
  const configRef = readNonEmptyString(value.configRef);
  return {
    providerId,
    ...(providerInstallationId === undefined ? {} : { providerInstallationId }),
    capabilities,
    ...(configRef === undefined ? {} : { configRef }),
    ...(isRecord(value.config) ? { config: value.config } : {}),
    ...(isRecord(value.policyOverrides) ? { policyOverrides: value.policyOverrides } : {})
  };
}

function parseCapabilityBindingInputs(value: unknown): readonly CreateProjectCapabilityBindingRequest[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const bindings = value.map(parseCapabilityBindingBody);
  return bindings.every((binding): binding is CreateProjectCapabilityBindingRequest => binding !== undefined) ? bindings : undefined;
}

function parseCapabilityBindingPatchBody(value: unknown): PatchProjectCapabilityBindingRequest | undefined {
  if (!isRecord(value)) return undefined;
  const capabilities = readStringArray(value.capabilities)?.filter((capability) => capability.length > 0);
  if ("capabilities" in value && (capabilities === undefined || capabilities.length === 0)) return undefined;
  const configRef = readNonEmptyString(value.configRef);
  const status = value.status === "active" || value.status === "disabled" ? value.status : undefined;
  if ("status" in value && status === undefined) return undefined;
  const patch: PatchProjectCapabilityBindingRequest = {
    ...(capabilities === undefined ? {} : { capabilities }),
    ...(configRef === undefined ? {} : { configRef }),
    ...(isRecord(value.config) ? { config: value.config } : {}),
    ...(isRecord(value.policyOverrides) ? { policyOverrides: value.policyOverrides } : {}),
    ...(status === undefined ? {} : { status })
  };
  return Object.keys(patch).length === 0 ? undefined : patch;
}

function parseProjectFilesystemBody(value: unknown): CreateProjectRequest["filesystem"] | undefined {
  if (!isRecord(value)) return undefined;
  const driver = value.driver === "process_local" || value.driver === "managed_workspace" || value.driver === "host_local" || value.driver === "sandbox_virtual" ? value.driver : undefined;
  if (driver === undefined) return undefined;
  const rootRef = readNonEmptyString(value.rootRef);
  if ((driver === "process_local" || driver === "host_local") && rootRef === undefined) return undefined;
  const placement = value.placement === "desktop_local" || value.placement === "docker_managed" || value.placement === "server_managed" || value.placement === "docker_bind_mount" ? value.placement : undefined;
  const displayPath = readNonEmptyString(value.displayPath);
  const containerPath = readNonEmptyString(value.containerPath);
  const shellMode = value.shellMode === "deny" || value.shellMode === "ask" || value.shellMode === "allow" ? value.shellMode : undefined;
  const accessMode = value.accessMode === "read_only" || value.accessMode === "staged_write" || value.accessMode === "read_write" ? value.accessMode : undefined;
  return { driver, ...(placement === undefined ? {} : { placement }), ...(rootRef === undefined ? {} : { rootRef }), ...(displayPath === undefined ? {} : { displayPath }), ...(containerPath === undefined ? {} : { containerPath }), ...(accessMode === undefined ? {} : { accessMode }), ...(shellMode === undefined ? {} : { shellMode }) };
}

function filesystemConfigFromBinding(binding: FileSystemBinding): NonNullable<CreateProjectRequest["filesystem"]> {
  return { driver: binding.driver, ...(binding.placement === undefined ? {} : { placement: binding.placement }), ...(binding.rootRef === undefined ? {} : { rootRef: binding.rootRef }), ...(binding.displayPath === undefined ? {} : { displayPath: binding.displayPath }), ...(binding.containerPath === undefined ? {} : { containerPath: binding.containerPath }), accessMode: binding.accessMode, ...(binding.shellMode === undefined ? {} : { shellMode: binding.shellMode }) };
}

async function verifyFilesystemConfig(filesystem: NonNullable<CreateProjectRequest["filesystem"]>): Promise<{ readonly status: "ok" | "failed"; readonly driver: string; readonly canonicalRoot?: string; readonly checks: readonly JsonObject[] }> {
  const driver = normalizeFilesystemDriver(filesystem.driver);
  if (driver === "managed_workspace") return { status: "ok", driver, checks: [{ code: "managed_workspace_allocatable", level: "ok", message: "Managed workspace root will be created inside the current Waggle runtime environment." }] };
  if (filesystem.rootRef !== undefined && isHostPathInDockerRuntime(filesystem.rootRef)) {
    return { status: "failed", driver, checks: [{ code: "HOST_PATH_NOT_ACCESSIBLE_FROM_CONTAINER", level: "error", message: "This Waggle service is running inside Docker and cannot access that host folder. Mount it into the container and use the container path, or start a local Waggle service." }] };
  }
  try {
    const stats = await stat(filesystem.rootRef ?? "");
    if (!stats.isDirectory()) return { status: "failed", driver, checks: [{ code: "process_local_root_not_directory", level: "error", message: "process_local rootRef must be an existing directory accessible to the current Waggle process." }] };
    const canonicalRoot = await realpath(filesystem.rootRef ?? "");
    return { status: "ok", driver, canonicalRoot, checks: [{ code: "process_local_root_directory", level: "ok", message: "process_local rootRef exists and is a directory accessible to the current Waggle process." }] };
  } catch (error) {
    return { status: "failed", driver, checks: [{ code: "process_local_root_unavailable", level: "error", message: error instanceof Error ? error.message : "process_local rootRef could not be verified." }] };
  }
}

function isHostPathInDockerRuntime(rootRef: string): boolean {
  if (!isDockerRuntime()) return false;
  return /^[A-Za-z]:[\\/]/.test(rootRef) || /^\\\\/.test(rootRef) || rootRef.startsWith("/Users/") || rootRef.startsWith("/Volumes/");
}

function isDockerRuntime(): boolean {
  return process.env.WAGGLE_RUNTIME_PLACEMENT === "docker" || process.env.WAGGLE_DEPLOYMENT_ENV === "docker" || process.env.container === "docker";
}

function projectAgentPackageBindingId(projectId: string, packageId: string): string {
  return `pab_${createHash("sha256").update(`${projectId}:${packageId}`).digest("hex").slice(0, 24)}`;
}

function readNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readQueryInteger(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function sendProjectFileError(result: { readonly error: string; readonly reason?: string }, reply: FastifyReply): unknown {
  const statusCode = result.error === "not_found" ? 404 : result.error === "denied" || result.error === "secret_redacted" ? 403 : 409;
  return reply.code(statusCode).send({ error: result.error, ...(result.reason === undefined ? {} : { reason: result.reason }) });
}

function sendProjectArtifactError(result: { readonly statusCode: number; readonly error: string; readonly reason?: string }, reply: FastifyReply): unknown {
  return reply.code(result.statusCode).send({ error: result.error, ...(result.reason === undefined ? {} : { reason: result.reason }) });
}

function readStringArray(value: unknown): readonly string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.length > 0) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type AgentPackageSource = NonNullable<AgentRunRecord["resolvedAgentPackageSource"]>;
type AgentSource = NonNullable<AgentRunRecord["resolvedAgentSource"]>;

type RunAgentPackageResolution =
  | { readonly status: "ok"; readonly manifest: AgentPackageManifest; readonly resolvedAgentPackageSource: AgentPackageSource; readonly binding?: AgentPackageBinding }
  | { readonly status: "error"; readonly statusCode: 404 | 409; readonly body: JsonObject };

type RunAgentResolution =
  | { readonly status: "ok"; readonly agent: AgentDefinition; readonly resolvedAgentSource: AgentSource }
  | { readonly status: "error"; readonly statusCode: 409; readonly body: JsonObject };

async function resolveRunAgentPackage(services: ControlPlaneServices, project: ProjectRecord, request: CreateProjectRunRequest): Promise<RunAgentPackageResolution> {
  if (request.agentPackageId !== undefined) {
    const manifest = await services.agentPackages.getPackage(request.agentPackageId);
    if (manifest === undefined) return { status: "error", statusCode: 404, body: { error: "agent_package_not_found", packageId: request.agentPackageId } };
    if (request.agentPackageVersion !== undefined && manifest.version !== request.agentPackageVersion) {
      return { status: "error", statusCode: 409, body: { error: "agent_package_version_mismatch", packageId: request.agentPackageId, requestedVersion: request.agentPackageVersion, manifestVersion: manifest.version } };
    }
    return { status: "ok", manifest, resolvedAgentPackageSource: "request" };
  }

  const binding = await resolveProjectDefaultPackageBinding(services, project.id);
  if (binding !== undefined) {
    const manifest = await services.agentPackages.getPackage(binding.packageId);
    if (manifest === undefined) return { status: "error", statusCode: 409, body: { error: "agent_package_default_missing", projectId: project.id, packageId: binding.packageId, source: "project_default" } };
    return { status: "ok", manifest, binding, resolvedAgentPackageSource: "project_default" };
  }

  const manifest = await services.agentPackages.getPackage(WAGGLE_DEFAULT_AGENT_PACKAGE_ID);
  if (manifest === undefined) return { status: "error", statusCode: 409, body: { error: "agent_package_default_missing", projectId: project.id, packageId: WAGGLE_DEFAULT_AGENT_PACKAGE_ID, source: "waggle_builtin_default" } };
  return { status: "ok", manifest, resolvedAgentPackageSource: "waggle_builtin_default" };
}

async function resolveProjectDefaultPackageBinding(services: ControlPlaneServices, projectId: string): Promise<AgentPackageBinding | undefined> {
  const bindings = (await services.storage.repositories.projectAgentPackageBindings.list()).filter((binding) => binding.projectId === projectId && binding.enabled);
  return bindings.find((binding) => binding.defaultFor?.includes("default") === true)
    ?? bindings.find((binding) => binding.defaultFor !== undefined && binding.defaultFor.length > 0)
    ?? bindings[0];
}

function resolveRunAgent(manifest: AgentPackageManifest, request: CreateProjectRunRequest, binding: AgentPackageBinding | undefined): RunAgentResolution {
  if (!Array.isArray(manifest.agents) || manifest.agents.length === 0) {
    return { status: "error", statusCode: 409, body: { error: "agent_required", packageId: manifest.packageId, reason: "agent_package_has_no_agents" } };
  }
  const agentIds = new Set<string>();
  for (const agent of manifest.agents) {
    if (agentIds.has(agent.agentId)) return { status: "error", statusCode: 409, body: { error: "agent_package_invalid", packageId: manifest.packageId, reason: "duplicate_agent_id", agentId: agent.agentId } };
    agentIds.add(agent.agentId);
  }

  if (request.agentId !== undefined) return resolveExplicitRunAgent(manifest, request.agentId);
  if (binding?.defaultAgentId !== undefined) {
    const resolved = resolveDefaultRunAgent(manifest, binding.defaultAgentId, "project_default");
    if (resolved.status === "ok") return resolved;
    return { status: "error", statusCode: 409, body: { ...resolved.body, source: "project_default" } };
  }
  const packageDefault = resolveDefaultRunAgent(manifest, manifest.defaultAgentId, "package_default");
  if (packageDefault.status === "ok") return packageDefault;
  const runnableAgents = manifest.agents.filter((agent) => agent.runnable?.fromRunRequest === true);
  if (runnableAgents.length === 1) return { status: "ok", agent: runnableAgents[0], resolvedAgentSource: "single_runnable_agent" };
  return packageDefault;
}

function resolveExplicitRunAgent(manifest: AgentPackageManifest, agentId: string): RunAgentResolution {
  const agent = manifest.agents.find((candidate) => candidate.agentId === agentId);
  if (agent === undefined) return { status: "error", statusCode: 409, body: { error: "agent_not_found", packageId: manifest.packageId, agentId } };
  if (agent.runnable?.fromRunRequest !== true) return { status: "error", statusCode: 409, body: { error: "agent_not_runnable", packageId: manifest.packageId, agentId } };
  return { status: "ok", agent, resolvedAgentSource: "request" };
}

function resolveDefaultRunAgent(manifest: AgentPackageManifest, agentId: string, source: Extract<AgentSource, "project_default" | "package_default">): RunAgentResolution {
  const agent = manifest.agents.find((candidate) => candidate.agentId === agentId);
  if (agent === undefined) return { status: "error", statusCode: 409, body: { error: "agent_not_found", packageId: manifest.packageId, agentId } };
  if (agent.runnable?.fromRunRequest !== true) return { status: "error", statusCode: 409, body: { error: "agent_not_runnable", packageId: manifest.packageId, agentId } };
  return { status: "ok", agent, resolvedAgentSource: source };
}

async function createProjectRunResponse(services: ControlPlaneServices, request: CreateProjectRunRequest, reply: FastifyReply): Promise<unknown> {
  const project = await resolveProjectForRun(services, request);
  if (project === undefined) {
    return reply.code(404).send({ error: "project_not_found" });
  }

  const packageResolution = await resolveRunAgentPackage(services, project, request);
  if (packageResolution.status !== "ok") return reply.code(packageResolution.statusCode).send(packageResolution.body);
  const { manifest, binding, resolvedAgentPackageSource } = packageResolution;
  if (project.policy.allowedAgentPackages !== undefined && !project.policy.allowedAgentPackages.includes(manifest.packageId)) {
    return reply.code(409).send({ error: request.agentPackageId === undefined ? "agent_package_default_forbidden" : "agent_package_not_allowed_for_project", projectId: project.id, packageId: manifest.packageId });
  }
  const agentResolution = resolveRunAgent(manifest, request, binding);
  if (agentResolution.status !== "ok") return reply.code(agentResolution.statusCode).send(agentResolution.body);

  const { project: resolvedProject, workspace } = await services.workspaces.resolveProjectWorkspace({ projectId: project.id, purpose: "run" });
  const session = await resolveOrCreateProjectSession({ services, project: resolvedProject, workspace, manifest, request, resolvedAgentPackageSource, resolvedAgent: agentResolution.agent, resolvedAgentSource: agentResolution.resolvedAgentSource });
  const idempotencySuffix = request.idempotencyKey === undefined ? undefined : stableIdSuffix(`${session.id}:${request.idempotencyKey}`);
  const runId = idempotencySuffix === undefined ? `run_${randomUUID()}` : `run_${idempotencySuffix}`;
  const workspaceViewId = idempotencySuffix === undefined ? undefined : `rwv_${idempotencySuffix}`;
  const inputRef = idempotencySuffix === undefined ? `input_ref_${runId}` : `input_ref_${idempotencySuffix}`;

  if (request.idempotencyKey !== undefined && workspaceViewId !== undefined) {
      const idempotent = await resolveIdempotentProjectRun({ services, sessionId: session.id, idempotencyKey: request.idempotencyKey, workspaceId: workspace.id, workspaceViewId, actorUserId: request.actorRef, inputRef, input: request.input, ...(request.providerRequest === undefined ? {} : { providerRequest: request.providerRequest }), ...(request.modelRequest === undefined ? {} : { modelRequest: request.modelRequest }), ...(request.agentPackageId === undefined ? {} : { requestedAgentPackageId: request.agentPackageId }), ...(request.agentId === undefined ? {} : { requestedAgentId: request.agentId }), resolvedAgentPackageSource, resolvedAgentId: agentResolution.agent.agentId, resolvedAgentSource: agentResolution.resolvedAgentSource });
    if (idempotent?.status === "conflict") {
      return reply.code(409).send({ error: "idempotency_conflict", scope: "create_run", idempotencyKey: request.idempotencyKey });
    }
    if (idempotent?.run !== undefined) {
      const existingView = idempotent.run.workspaceViewId === undefined ? undefined : await services.storage.repositories.runWorkspaceViews.get(idempotent.run.workspaceViewId);
      const workspaceView = existingView ?? await services.workspaces.createRunWorkspaceView({ id: workspaceViewId, project: resolvedProject, workspace, runId: idempotent.run.id });
      const filesystemBinding = await services.projects.activeFilesystemBinding(resolvedProject.id);
      return reply.code(201).send(publicProjectRunView(idempotent.run, resolvedProject, workspaceView, filesystemBinding));
    }
  }

  const workspaceView = await services.workspaces.createRunWorkspaceView({
    ...(workspaceViewId === undefined ? {} : { id: workspaceViewId }),
    project: resolvedProject,
    workspace,
    runId
  });
  let run: AgentRunRecord;
  try {
    run = await services.runs.create({
    id: runId,
    sessionId: session.id,
    projectId: resolvedProject.id,
    workspaceId: workspace.id,
    actorUserId: request.actorRef,
    input: request.input,
    inputRef,
    workspaceViewId: workspaceView.id,
    ...(request.providerRequest === undefined ? {} : { providerRequest: request.providerRequest }),
    ...(request.modelRequest === undefined ? {} : { modelRequest: request.modelRequest }),
    ...(request.agentPackageId === undefined ? {} : { requestedAgentPackageId: request.agentPackageId }),
    ...(request.agentId === undefined ? {} : { requestedAgentId: request.agentId }),
    resolvedAgentPackageSource,
    resolvedAgentId: agentResolution.agent.agentId,
    resolvedAgentSource: agentResolution.resolvedAgentSource,
    ...(request.idempotencyKey === undefined ? {} : { idempotencyKey: request.idempotencyKey })
    });
  } catch (error) {
    if (error instanceof ProviderResolutionError) {
      return reply.code(409).send({ error: error.code, message: error.message, details: error.details });
    }
    if (error instanceof RequiredCapabilityMissingError) {
      return reply.code(409).send({ error: error.code, message: error.message, missingCapabilities: error.missingCapabilities });
    }
    if (error instanceof RunModelPolicyError) {
      return reply.code(409).send({ error: error.code, message: error.message, details: error.details });
    }
    if (error instanceof AgentSessionArchivedError) {
      return reply.code(409).send({ error: error.code, message: error.messageText, sessionId: error.sessionId });
    }
    throw error;
  }

  const filesystemBinding = await services.projects.activeFilesystemBinding(resolvedProject.id);
  return reply.code(201).send(publicProjectRunView(run, resolvedProject, workspaceView, filesystemBinding));
}

async function resolveIdempotentProjectRun(input: { readonly services: ControlPlaneServices; readonly sessionId: string; readonly idempotencyKey: string; readonly workspaceId: string; readonly workspaceViewId: string; readonly actorUserId: string; readonly inputRef: string; readonly input: JsonObject; readonly providerRequest?: CreateProjectRunRequest["providerRequest"]; readonly modelRequest?: CreateProjectRunRequest["modelRequest"]; readonly requestedAgentPackageId?: string; readonly requestedAgentId?: string; readonly resolvedAgentPackageSource: AgentPackageSource; readonly resolvedAgentId: string; readonly resolvedAgentSource: AgentSource }): Promise<{ readonly status: "conflict" } | { readonly status: "found"; readonly run?: AgentRunRecord } | undefined> {
  const record = await input.services.storage.repositories.idempotencyKeys.get(`create_run:${input.sessionId}:${input.idempotencyKey}`);
  if (record === undefined) {
    return undefined;
  }
  const requestHash = stableHash({
    sessionId: input.sessionId,
    productId: "",
    workspaceId: input.workspaceId,
    workspaceViewId: "",
    actorUserId: input.actorUserId,
    inputRef: input.inputRef,
    input: input.input,
    requestedAgentPackageId: input.requestedAgentPackageId ?? "",
    requestedAgentId: input.requestedAgentId ?? "",
    resolvedAgentPackageSource: input.resolvedAgentPackageSource,
    resolvedAgentId: input.resolvedAgentId,
    resolvedAgentSource: input.resolvedAgentSource,
    contextPatch: {},
    providerRequest: input.providerRequest ?? {},
    model: {},
    modelRequest: input.modelRequest === undefined ? {} : sanitizeProjectRunModelRequest(input.modelRequest)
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

function sanitizeProjectRunModelRequest(request: NonNullable<CreateProjectRunRequest["modelRequest"]>): JsonObject {
  return {
    ...(request.connectionId === undefined ? {} : { connectionId: request.connectionId }),
    ...(request.providerId === undefined ? {} : { providerId: request.providerId }),
    ...(request.providerKind === undefined ? {} : { providerKind: request.providerKind }),
    ...(request.modelId === undefined ? {} : { modelId: request.modelId }),
    ...(request.smallModelId === undefined ? {} : { smallModelId: request.smallModelId }),
    ...(request.baseUrl === undefined ? {} : { baseUrl: request.baseUrl }),
    ...(request.settings === undefined ? {} : { settings: request.settings }),
    ...(request.reason === undefined ? {} : { reason: request.reason }),
    ...(request.credential === undefined ? {} : { credential: request.credential.type === "inline_api_key" ? { type: "inline_api_key", persist: false, ttlSeconds: request.credential.ttlSeconds, redacted: true } : { ...request.credential } })
  };
}

async function resolveProjectForRun(services: ControlPlaneServices, request: CreateProjectRunRequest): Promise<ProjectRecord | undefined> {
  if (request.projectId !== undefined) return services.projects.get(request.projectId);
  if (request.project === undefined) return undefined;
  return (await services.projects.upsert(request.project)).project;
}

async function resolveOrCreateProjectSession(input: { readonly services: ControlPlaneServices; readonly project: ProjectRecord; readonly workspace: WorkspaceRecord; readonly manifest: AgentPackageManifest; readonly request: CreateProjectRunRequest; readonly resolvedAgentPackageSource: AgentPackageSource; readonly resolvedAgent: AgentDefinition; readonly resolvedAgentSource: AgentSource }) {
  const sessions = await input.services.storage.repositories.agentSessions.list();
  const existing = sessions.find((session) => session.projectId === input.project.id && session.workspaceId === input.workspace.id && session.actorUserId === input.request.actorRef && session.packageRef.id === input.manifest.packageId && session.packageRef.version === input.manifest.version && session.status === "active");
  if (existing !== undefined) {
    return existing;
  }

  const metadata: JsonObject = {
    projectRunSession: true,
    projectId: input.project.id,
    agentResolution: {
      ...(input.request.agentPackageId === undefined ? {} : { requestedAgentPackageId: input.request.agentPackageId }),
      ...(input.request.agentPackageVersion === undefined ? {} : { requestedAgentPackageVersion: input.request.agentPackageVersion }),
      ...(input.request.agentId === undefined ? {} : { requestedAgentId: input.request.agentId }),
      resolvedAgentPackageId: input.manifest.packageId,
      resolvedAgentPackageVersion: input.manifest.version,
      resolvedAgentPackageSource: input.resolvedAgentPackageSource,
      resolvedAgentId: input.resolvedAgent.agentId,
      resolvedAgentSource: input.resolvedAgentSource
    },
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

function isArchivedSessionStatus(status: string): boolean {
  return status === "archived" || status === "closed";
}

function stableIdSuffix(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function stableHash(value: unknown): string {
  return `sha256:${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}
