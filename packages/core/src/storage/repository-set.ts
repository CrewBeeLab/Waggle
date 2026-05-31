import type {
  AgentPackageManifest,
  AgentPackageVersion,
  AgentRunRecord,
  AgentSessionRecord,
  ProductIntegrationRegistryRecord,
  RunTraceEvent,
  ToolDefinition
} from "@crewbeelab/waggle-protocol";
import type {
  AuditRecord,
  CallbackDeliveryRecord,
  IdempotencyKeyRecord,
  OutboxEventRecord,
  PermissionDecisionRecord,
  RetentionRecord,
  RunPermissionBoundaryStorageRecord,
  RunQueueRecord,
  ToolCallRecord,
  WorkerHeartbeatRecord,
  WorkerLeaseRecord
} from "./repository-records.js";
import type {
  WaggleRepositories,
  WaggleRepository
} from "./repositories.js";

export type RepositoryKeyOf<TEntity> = (entity: TEntity) => string;

export interface RepositorySetFactory {
  create<TEntity>(id: string, keyOf: RepositoryKeyOf<TEntity>): WaggleRepository<TEntity>;
}

export function createRepositorySetWithFactory(factory: RepositorySetFactory): WaggleRepositories {
  return {
    productIntegrations: factory.create<ProductIntegrationRegistryRecord>("product_integrations", (integration) => integration.productId),
    agentPackages: factory.create<AgentPackageManifest>("agent_packages", (manifest) => manifest.packageId),
    agentPackageVersions: factory.create<AgentPackageVersion>("agent_package_versions", (version) => version.id),
    toolDefinitions: factory.create<ToolDefinition>("tool_definitions", (tool) => tool.name),
    agentSessions: factory.create<AgentSessionRecord>("agent_sessions", (session) => session.id),
    agentRuns: factory.create<AgentRunRecord>("agent_runs", (run) => run.id),
    runPermissionBoundaries: factory.create<RunPermissionBoundaryStorageRecord>("run_permission_boundaries", (boundary) => boundary.boundaryId),
    toolCalls: factory.create<ToolCallRecord>("tool_calls", (toolCall) => toolCall.id),
    permissionDecisions: factory.create<PermissionDecisionRecord>("permission_decisions", (decision) => decision.id),
    traceEvents: factory.create<RunTraceEvent>("trace_events", (event) => event.id),
    auditRecords: factory.create<AuditRecord>("audit_records", (record) => record.id),
    idempotencyKeys: factory.create<IdempotencyKeyRecord>("idempotency_keys", (record) => record.id),
    runQueue: factory.create<RunQueueRecord>("run_queue", (record) => record.id),
    workerLeases: factory.create<WorkerLeaseRecord>("worker_leases", (record) => record.id),
    workerHeartbeats: factory.create<WorkerHeartbeatRecord>("worker_heartbeats", (record) => record.id),
    outboxEvents: factory.create<OutboxEventRecord>("outbox_events", (record) => record.id),
    callbackDeliveries: factory.create<CallbackDeliveryRecord>("callback_deliveries", (record) => record.id),
    retentionRecords: factory.create<RetentionRecord>("retention_records", (record) => record.id)
  };
}
