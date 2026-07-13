import type { AgentRunRecord, AgentSessionRecord, FileSystemBinding, JsonObject, ProjectRecord, PublicProjectSessionView, PublicProjectView, PublicProjectWorkspaceSummary, RunWorkspaceView } from "@crewbeelab/waggle-protocol";

export function publicProjectView(project: ProjectRecord, filesystemBinding: FileSystemBinding | undefined): PublicProjectView {
  return {
    projectId: project.id,
    displayName: project.displayName,
    status: project.status,
    workspaceSummary: publicProjectWorkspaceSummary(project, filesystemBinding),
    ...(project.external === undefined ? {} : { external: project.external }),
    ...(project.metadata === undefined ? {} : { metadata: project.metadata }),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  };
}

export function publicProjectWorkspaceSummary(project: ProjectRecord, filesystemBinding: FileSystemBinding | undefined): PublicProjectWorkspaceSummary {
  if (filesystemBinding === undefined || filesystemBinding.status !== "active") return { classification: "unavailable" };
  if (project.metadata?.createdFromTemplate !== "desktop-default") return { classification: "product_workspace" };
  if (filesystemBinding.driver === "managed_workspace" || filesystemBinding.driver === "sandbox_virtual") {
    return {
      classification: "managed_workspace",
      ...(filesystemBinding.displayPath === undefined ? {} : { displayPath: filesystemBinding.displayPath })
    };
  }
  const displayPath = filesystemBinding.displayPath ?? filesystemBinding.rootRef;
  return {
    classification: "local_folder",
    ...(displayPath === undefined ? {} : { displayPath })
  };
}

export function publicProjectRunView(run: AgentRunRecord, project: ProjectRecord, _workspaceView: RunWorkspaceView, filesystemBinding: FileSystemBinding | undefined): JsonObject {
  return {
    runId: run.id,
    id: run.id,
    status: run.status,
    projectId: project.id,
    agentPackageId: run.packageRef.id,
    agentPackageVersion: run.packageRef.version,
    ...(run.requestedAgentPackageId === undefined ? {} : { requestedAgentPackageId: run.requestedAgentPackageId }),
    ...(run.requestedAgentId === undefined ? {} : { requestedAgentId: run.requestedAgentId }),
    ...(run.resolvedAgentPackageSource === undefined ? {} : { resolvedAgentPackageSource: run.resolvedAgentPackageSource }),
    ...(run.resolvedAgentId === undefined ? {} : { resolvedAgentId: run.resolvedAgentId }),
    ...(run.resolvedAgentSource === undefined ? {} : { resolvedAgentSource: run.resolvedAgentSource }),
    actorUserId: run.actorUserId,
    inputRef: run.inputRef,
    ...(run.idempotencyKey === undefined ? {} : { idempotencyKey: run.idempotencyKey }),
    project: publicProjectView(project, filesystemBinding)
  };
}

export function publicProjectSessionView(session: AgentSessionRecord): PublicProjectSessionView {
  const archivedAt = session.archivedAt ?? session.closedAt;
  return {
    sessionId: session.id,
    id: session.id,
    ...(session.projectId === undefined ? {} : { projectId: session.projectId }),
    actorUserId: session.actorUserId,
    packageRef: session.packageRef,
    status: String(session.status) === "closed" ? "archived" : session.status,
    environmentId: session.environmentId,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    ...(archivedAt === undefined ? {} : { archivedAt }),
    ...(session.metadata === undefined ? {} : { metadata: session.metadata })
  };
}
