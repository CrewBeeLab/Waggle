import type { AgentRunRecord } from "@crewbeelab/waggle-protocol";

export interface PublicAgentRunView {
  readonly id: string;
  readonly sessionId: string;
  readonly projectId?: string;
  readonly productId: string;
  readonly actorUserId: string;
  readonly packageRef: AgentRunRecord["packageRef"];
  readonly status: AgentRunRecord["status"];
  readonly inputRef: string;
  readonly model?: AgentRunRecord["model"];
  readonly runModelSurfaceId?: string;
  readonly runPermissionBoundaryId?: string;
  readonly workerId?: string;
  readonly environmentId?: string;
  readonly idempotencyKey?: string;
  readonly createdAt: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly updatedAt?: string;
  readonly failure?: AgentRunRecord["failure"];
  readonly resultSummary?: AgentRunRecord["resultSummary"];
  readonly metadata?: AgentRunRecord["metadata"];
}

export function publicAgentRunView(run: AgentRunRecord): PublicAgentRunView {
  return {
    id: run.id,
    sessionId: run.sessionId,
    ...(run.projectId === undefined ? {} : { projectId: run.projectId }),
    productId: run.productId,
    actorUserId: run.actorUserId,
    packageRef: run.packageRef,
    status: run.status,
    inputRef: run.inputRef,
    ...(run.model === undefined ? {} : { model: run.model }),
    ...(run.runModelSurfaceId === undefined ? {} : { runModelSurfaceId: run.runModelSurfaceId }),
    ...(run.runPermissionBoundaryId === undefined ? {} : { runPermissionBoundaryId: run.runPermissionBoundaryId }),
    ...(run.workerId === undefined ? {} : { workerId: run.workerId }),
    ...(run.environmentId === undefined ? {} : { environmentId: run.environmentId }),
    ...(run.idempotencyKey === undefined ? {} : { idempotencyKey: run.idempotencyKey }),
    createdAt: run.createdAt,
    ...(run.startedAt === undefined ? {} : { startedAt: run.startedAt }),
    ...(run.completedAt === undefined ? {} : { completedAt: run.completedAt }),
    ...(run.updatedAt === undefined ? {} : { updatedAt: run.updatedAt }),
    ...(run.failure === undefined ? {} : { failure: run.failure }),
    ...(run.resultSummary === undefined ? {} : { resultSummary: run.resultSummary }),
    ...(run.metadata === undefined ? {} : { metadata: run.metadata })
  };
}
