import type { AgentRunRecord, JsonObject, ProjectRecord, PublicProjectView, PublicProjectWorkspaceView, RunWorkspaceView, WorkspaceRecord } from "@crewbeelab/waggle-protocol";

export function publicProjectView(project: ProjectRecord, workspace: WorkspaceRecord | undefined): PublicProjectView {
  return {
    projectId: project.id,
    displayName: project.displayName,
    kind: project.kind,
    status: project.status,
    ...(workspace === undefined ? {} : { workspace: publicProjectWorkspaceView(project, workspace) }),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  };
}

function publicProjectWorkspaceView(project: ProjectRecord, workspace: WorkspaceRecord): PublicProjectWorkspaceView {
  return {
    ...(project.source === undefined ? {} : { source: project.source }),
    rootUri: workspace.rootUri,
    ...(workspace.rootPath === undefined ? {} : { rootPath: workspace.rootPath })
  };
}

export function publicProjectRunView(run: AgentRunRecord, project: ProjectRecord, workspaceView: RunWorkspaceView): JsonObject {
  return {
    runId: run.id,
    id: run.id,
    status: run.status,
    projectId: project.id,
    actorUserId: run.actorUserId,
    inputRef: run.inputRef,
    ...(run.idempotencyKey === undefined ? {} : { idempotencyKey: run.idempotencyKey }),
    project: publicProjectView(project, undefined),
    workspace: {
      rootUri: workspaceView.rootUri,
      ...(workspaceView.rootPath === undefined ? {} : { rootPath: workspaceView.rootPath }),
      cwdUri: workspaceView.cwdUri,
      runDir: workspaceView.runDir,
      scratchDir: workspaceView.scratchDir,
      artifactDir: workspaceView.artifactDir,
      patchDir: workspaceView.patchDir,
      contextDir: workspaceView.contextDir,
      accessMode: workspaceView.accessMode,
      overlayMode: workspaceView.overlayMode
    }
  };
}
