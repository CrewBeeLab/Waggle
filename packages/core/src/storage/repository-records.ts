import type { JsonObject, MemoryRecord } from "@crewbeelab/waggle-protocol";

export interface MemoryProposalRecord {
  readonly id: string;
  readonly proposalType: "memory_write" | "memory_forget";
  readonly runId?: string;
  readonly sessionId?: string;
  readonly packageId?: string;
  readonly workspaceId?: string;
  readonly ownerUserId?: string;
  readonly targetMemoryId?: string;
  readonly proposedMemory?: MemoryRecord;
  readonly reason: string;
  readonly status: "pending" | "approved" | "rejected" | "applied";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ToolCallRecord {
  readonly id: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly callingAgentId?: string;
  readonly delegatedFromAgentId?: string;
  readonly toolName: string;
  readonly status: "requested" | "allowed" | "denied" | "executed" | "failed";
  readonly input: JsonObject;
  readonly output?: JsonObject;
  readonly createdAt: string;
}

export interface ProviderInvocationRecord {
  readonly id: string;
  readonly runId: string;
  readonly toolCallId: string;
  readonly providerId: string;
  readonly providerInstallationId: string;
  readonly toolName: string;
  readonly requestId: string;
  readonly idempotencyKey?: string;
  readonly status: "requested" | "denied" | "executed" | "failed";
  readonly latencyMs?: number;
  readonly inputHash?: string;
  readonly outputHash?: string;
  readonly redactionSummary?: JsonObject;
  readonly auditRef?: string;
  readonly createdAt: string;
}

export interface ContextFetchRecord {
  readonly id: string;
  readonly runId: string;
  readonly contextFetchId: string;
  readonly providerId: string;
  readonly providerInstallationId: string;
  readonly contextKey: string;
  readonly requestId: string;
  readonly status: "requested" | "fetched" | "failed";
  readonly snapshotVersion?: string;
  readonly hash?: string;
  readonly summary?: string;
  readonly redactionSummary?: JsonObject;
  readonly evidencePolicy: "store_snapshot" | "store_ref_hash" | "store_summary_only" | "none";
  readonly createdAt: string;
}

export interface PermissionDecisionRecord {
  readonly id: string;
  readonly runId: string;
  readonly toolCallId?: string;
  readonly callingAgentId?: string;
  readonly delegatedFromAgentId?: string;
  readonly decision: "allow" | "ask" | "deny";
  readonly reason: string;
  readonly details: JsonObject;
  readonly createdAt: string;
}

export interface AuditRecord {
  readonly id: string;
  readonly runId?: string;
  readonly actor: string;
  readonly action: string;
  readonly subject: JsonObject;
  readonly details: JsonObject;
  readonly createdAt: string;
}

export interface RunPermissionBoundaryStorageRecord {
  readonly kind: "RunPermissionBoundaryStorageRecord";
  readonly boundaryId: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly packageVersion: string;
  readonly rootAgentId?: string;
  readonly allowedAgentIds?: readonly string[];
  readonly agentRules?: JsonObject;
  readonly agentGraphHash?: string;
  readonly environmentRef: string;
  readonly allowedTools: readonly string[];
  readonly deniedTools: readonly string[];
  readonly askTools: readonly string[];
  readonly confirmationRules: readonly JsonObject[];
  readonly providerRules?: JsonObject;
  readonly modelRules?: JsonObject;
  readonly sandboxRules: readonly JsonObject[];
  readonly auditRequired: boolean;
  readonly policyHash: string;
  readonly toolSchemaHash?: string;
  readonly packageHash?: string;
  readonly boundaryHash?: string;
  readonly verification: JsonObject;
  readonly status: "active" | "expired" | "revoked";
  readonly compiledAt: string;
  readonly expiresAt: string;
  readonly revokedAt?: string;
}

export interface IdempotencyKeyRecord {
  readonly id: string;
  readonly scope: "create_session" | "create_run" | "tool_call" | "callback_delivery";
  readonly key: string;
  readonly requestHash: string;
  readonly status: "pending" | "completed" | "failed";
  readonly resultRef?: string;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface RunQueueRecord {
  readonly id: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly workerProfile: "product_api" | "coding_workspace" | "native_harness" | "sandbox_job";
  readonly status: "queued" | "claimed" | "running" | "completed" | "failed" | "cancelled" | "expired";
  readonly priority: number;
  readonly availableAt: string;
  readonly leaseId?: string;
  readonly attempts: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface WorkerLeaseRecord {
  readonly id: string;
  readonly workerId: string;
  readonly runId?: string;
  readonly poolId: string;
  readonly status: "active" | "released" | "expired" | "revoked";
  readonly acquiredAt: string;
  readonly expiresAt: string;
  readonly heartbeatAt: string;
  readonly metadata: JsonObject;
}

export interface WorkerHeartbeatRecord {
  readonly id: string;
  readonly workerId: string;
  readonly poolId: string;
  readonly status: "starting" | "healthy" | "draining" | "unhealthy" | "stopped";
  readonly activeRunIds: readonly string[];
  readonly capacity: JsonObject;
  readonly observedAt: string;
}

export interface OutboxEventRecord {
  readonly id: string;
  readonly aggregateType: "run" | "tool_call" | "confirmation" | "package" | "worker";
  readonly aggregateId: string;
  readonly eventType: string;
  readonly payload: JsonObject;
  readonly status: "pending" | "delivering" | "delivered" | "failed" | "dead_letter";
  readonly availableAt: string;
  readonly attempts: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CallbackDeliveryRecord {
  readonly id: string;
  readonly outboxEventId: string;
  readonly productId: string;
  readonly runId?: string;
  readonly callbackUrl?: string;
  readonly status: "pending" | "delivering" | "delivered" | "failed" | "dead_letter";
  readonly idempotencyKey: string;
  readonly attempts: number;
  readonly nextAttemptAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly lastError?: string;
}

export interface RetentionRecord {
  readonly id: string;
  readonly subjectType: "run" | "trace" | "audit" | "callback" | "package";
  readonly subjectId: string;
  readonly retentionClass: "standard" | "audit" | "short_lived";
  readonly deleteAfter: string;
  readonly status: "active" | "eligible" | "deleted" | "legal_hold";
  readonly createdAt: string;
  readonly updatedAt: string;
}
