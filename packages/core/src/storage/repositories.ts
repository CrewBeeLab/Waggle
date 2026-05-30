import type {
  AgentPackageManifest,
  AgentPackageVersion,
  AgentRunRecord,
  AgentSessionRecord,
  JsonObject,
  ProductIntegrationManifest,
  RunTraceEvent,
  ToolDefinition
} from "@crewbeelab/waggle-sdk";
import { createRepositorySetWithFactory } from "./repository-set.js";

export interface RepositoryOperationResult {
  readonly id: string;
  readonly status: "created" | "updated" | "deleted" | "found" | "not_found";
}

export type WaggleRepositoryStatus = RepositoryOperationResult["status"];

export interface WaggleRepository<TEntity> {
  readonly id: string;
  create(input: TEntity): Promise<RepositoryOperationResult>;
  upsert(input: TEntity): Promise<RepositoryOperationResult>;
  get(id: string): Promise<TEntity | undefined>;
  list(): Promise<readonly TEntity[]>;
}

export interface ToolCallRecord {
  readonly id: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly toolName: string;
  readonly status: "requested" | "allowed" | "denied" | "executed" | "failed";
  readonly input: JsonObject;
  readonly output?: JsonObject;
  readonly createdAt: string;
}

export interface PermissionDecisionRecord {
  readonly id: string;
  readonly runId: string;
  readonly toolCallId?: string;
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
  readonly environmentRef: string;
  readonly allowedTools: readonly string[];
  readonly deniedTools: readonly string[];
  readonly askTools: readonly string[];
  readonly confirmationRules: readonly JsonObject[];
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

export interface RegistryRepositories {
  readonly productIntegrations: WaggleRepository<ProductIntegrationManifest>;
  readonly agentPackages: WaggleRepository<AgentPackageManifest>;
  readonly agentPackageVersions: WaggleRepository<AgentPackageVersion>;
  readonly toolDefinitions: WaggleRepository<ToolDefinition>;
}

export interface RuntimeStateRepositories {
  readonly agentSessions: WaggleRepository<AgentSessionRecord>;
  readonly agentRuns: WaggleRepository<AgentRunRecord>;
  readonly runPermissionBoundaries: WaggleRepository<RunPermissionBoundaryStorageRecord>;
  readonly toolCalls: WaggleRepository<ToolCallRecord>;
  readonly permissionDecisions: WaggleRepository<PermissionDecisionRecord>;
  readonly traceEvents: WaggleRepository<RunTraceEvent>;
  readonly auditRecords: WaggleRepository<AuditRecord>;
}

export interface CoordinationRepositories {
  readonly idempotencyKeys: WaggleRepository<IdempotencyKeyRecord>;
  readonly runQueue: WaggleRepository<RunQueueRecord>;
  readonly workerLeases: WaggleRepository<WorkerLeaseRecord>;
  readonly workerHeartbeats: WaggleRepository<WorkerHeartbeatRecord>;
  readonly outboxEvents: WaggleRepository<OutboxEventRecord>;
  readonly callbackDeliveries: WaggleRepository<CallbackDeliveryRecord>;
  readonly retentionRecords: WaggleRepository<RetentionRecord>;
}

export interface WaggleRepositories extends RegistryRepositories, RuntimeStateRepositories, CoordinationRepositories {}

export type WaggleMvpRepositories = WaggleRepositories;

export class InMemoryRepository<TEntity> implements WaggleRepository<TEntity> {
  readonly #records = new Map<string, TEntity>();

  constructor(readonly id: string, readonly keyOf: (entity: TEntity) => string) {}

  async create(input: TEntity): Promise<RepositoryOperationResult> {
    const id = this.keyOf(input);
    if (this.#records.has(id)) {
      return { id, status: "updated" };
    }

    this.#records.set(id, input);
    return { id, status: "created" };
  }

  async upsert(input: TEntity): Promise<RepositoryOperationResult> {
    const id = this.keyOf(input);
    const status: WaggleRepositoryStatus = this.#records.has(id) ? "updated" : "created";
    this.#records.set(id, input);
    return { id, status };
  }

  async get(id: string): Promise<TEntity | undefined> {
    return this.#records.get(id);
  }

  async list(): Promise<readonly TEntity[]> {
    return [...this.#records.values()];
  }
}

export function createInMemoryRegistryRepositories(): RegistryRepositories {
  return {
    productIntegrations: new InMemoryRepository<ProductIntegrationManifest>("product_integrations", (integration) => integration.productId),
    agentPackages: new InMemoryRepository<AgentPackageManifest>("agent_packages", (manifest) => manifest.packageId),
    agentPackageVersions: new InMemoryRepository<AgentPackageVersion>("agent_package_versions", (version) => version.id),
    toolDefinitions: new InMemoryRepository<ToolDefinition>("tool_definitions", (tool) => tool.name)
  };
}

export function createInMemoryWaggleRepositories(): WaggleRepositories {
  return createRepositorySetWithFactory({
    create: (id, keyOf) => new InMemoryRepository(id, keyOf)
  });
}

export function createInMemoryMvpRepositories(): WaggleMvpRepositories {
  return createInMemoryWaggleRepositories();
}

export const repositoryMvpImplementationPlan = {
  productionBackend: "postgresql",
  testBackend: "in_memory_repository_contract",
  dependencyInjectionOwner: "control_plane_composition_root",
  runnerDirectStorageAccess: false,
  implementationStatus: "contract_skeleton"
} as const;
