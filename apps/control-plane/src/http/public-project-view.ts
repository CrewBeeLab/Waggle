import type { AgentRunRecord, AgentSessionRecord, FileSystemBinding, JsonObject, ProjectRecord, PublicProjectSessionLatestRunSummary, PublicProjectSessionRunStatus, PublicProjectSessionView, PublicProjectView, PublicProjectWorkspaceSummary, RunTraceEvent, RunWorkspaceView } from "@crewbeelab/waggle-protocol";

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

export function publicProjectSessionView(session: AgentSessionRecord, latestRunSummary: PublicProjectSessionLatestRunSummary = idleProjectSessionRunSummary(session)): PublicProjectSessionView {
  const archivedAt = session.archivedAt ?? session.closedAt;
  const metadata = publicProjectSessionMetadata(session.metadata);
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
    latestRunSummary,
    ...(metadata === undefined ? {} : { metadata })
  };
}

export function publicProjectSessionLatestRunSummary(session: AgentSessionRecord, runs: readonly AgentRunRecord[], traceEvents: readonly RunTraceEvent[]): PublicProjectSessionLatestRunSummary {
  const latestRun = runs
    .filter((run) => run.sessionId === session.id)
    .sort(compareRunsByCreation)[0];
  if (latestRun === undefined) return idleProjectSessionRunSummary(session);

  const status = publicProjectSessionRunStatus(latestRun.status);
  return {
    runId: latestRun.id,
    status,
    updatedAt: latestRun.updatedAt ?? latestRun.completedAt ?? latestRun.startedAt ?? latestRun.createdAt,
    pendingConfirmationCount: terminalPublicRunStatuses.has(status)
      ? 0
      : pendingConfirmationCount(latestRun, traceEvents)
  };
}

const terminalPublicRunStatuses = new Set<PublicProjectSessionRunStatus>(["succeeded", "failed", "cancelled", "expired"]);

function idleProjectSessionRunSummary(session: AgentSessionRecord): PublicProjectSessionLatestRunSummary {
  return { status: "idle", updatedAt: session.updatedAt, pendingConfirmationCount: 0 };
}

function publicProjectSessionRunStatus(status: AgentRunRecord["status"]): PublicProjectSessionRunStatus {
  if (status === "waiting_for_confirmation") return "waiting_for_approval";
  if (status === "succeeded" || status === "failed" || status === "cancelled" || status === "expired") return status;
  return "running";
}

function compareRunsByCreation(left: AgentRunRecord, right: AgentRunRecord): number {
  return right.createdAt.localeCompare(left.createdAt)
    || (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "")
    || right.id.localeCompare(left.id);
}

function pendingConfirmationCount(run: AgentRunRecord, traceEvents: readonly RunTraceEvent[]): number {
  const unresolved = new Set<string>();
  const events = traceEvents
    .filter((event) => event.runId === run.id)
    .sort((left, right) => left.sequence - right.sequence || left.id.localeCompare(right.id));
  for (const event of events) {
    const confirmationId = confirmationIdFromTrace(event);
    if (confirmationId === undefined) continue;
    if (event.type === "confirmation.required" || event.type === "confirmation.requested" || event.type === "run.waiting_for_confirmation") {
      unresolved.add(confirmationId);
    } else if (event.type === "confirmation.recorded" || event.type === "confirmation.resolved" || event.type === "confirmation.received") {
      unresolved.delete(confirmationId);
    }
  }
  return run.status === "waiting_for_confirmation" ? Math.max(1, unresolved.size) : unresolved.size;
}

function confirmationIdFromTrace(event: RunTraceEvent): string | undefined {
  for (const value of [event.payload.confirmationId, event.payload.proposalId]) {
    if (typeof value === "string" && value.length > 0) return value;
  }
  const proposal = event.payload.businessEffectProposal;
  if (typeof proposal === "object" && proposal !== null && !Array.isArray(proposal)) {
    const proposalId = (proposal as Record<string, unknown>).proposalId;
    if (typeof proposalId === "string" && proposalId.length > 0) return proposalId;
  }
  return undefined;
}

function publicProjectSessionMetadata(metadata: JsonObject | undefined): JsonObject | undefined {
  if (metadata === undefined) return undefined;
  const { sessionSummary: _internalSessionSummary, ...publicMetadata } = metadata;
  return publicMetadata;
}
