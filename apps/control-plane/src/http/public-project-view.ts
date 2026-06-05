import type { AgentRunRecord, JsonObject, ProjectRecord, PublicProjectView, RunWorkspaceView, WorkspaceRecord } from "@crewbeelab/waggle-protocol";

export function publicProjectView(project: ProjectRecord, _workspace: WorkspaceRecord | undefined): PublicProjectView {
  return {
    projectId: project.id,
    displayName: project.displayName,
    kind: project.kind,
    status: project.status,
    ...(project.external === undefined ? {} : { external: project.external }),
    ...(project.source === undefined ? {} : { source: project.source }),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  };
}

export function publicProjectRunView(run: AgentRunRecord, project: ProjectRecord, _workspaceView: RunWorkspaceView): JsonObject {
  return {
    runId: run.id,
    id: run.id,
    status: run.status,
    projectId: project.id,
    actorUserId: run.actorUserId,
    inputRef: run.inputRef,
    ...(run.idempotencyKey === undefined ? {} : { idempotencyKey: run.idempotencyKey }),
    project: publicProjectView(project, undefined)
  };
}
