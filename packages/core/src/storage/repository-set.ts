import type {
  AgentPackageManifest,
  AgentPackageVersion,
  AgentPackageBinding,
  AgentRunRecord,
  AgentSessionRecord,
  ChangeProposal,
  FileSystemBinding,
  MemoryRecord,
  ProductIntegrationRegistryRecord,
  ProviderBinding,
  ProviderInstallation,
  ReleaseRecord,
  ProjectRecord,
  RunWorkspaceView,
  RunTraceEvent,
  ToolDefinition,
  WorkspaceFileOperation,
  WorkspaceRecord,
  WorkspaceSnapshot
} from "@crewbeelab/waggle-protocol";
import type {
  AuditRecord,
  CallbackDeliveryRecord,
  IdempotencyKeyRecord,
  MemoryProposalRecord,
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
    providerInstallations: factory.create<ProviderInstallation>("provider_installations", (installation) => installation.id),
    projects: factory.create<ProjectRecord>("projects", (project) => project.id),
    projectAgentPackageBindings: factory.create<AgentPackageBinding>("project_agent_package_bindings", (binding) => binding.id),
    providerBindings: factory.create<ProviderBinding>("provider_bindings", (binding) => binding.id),
    filesystemBindings: factory.create<FileSystemBinding>("filesystem_bindings", (binding) => binding.id),
    workspaces: factory.create<WorkspaceRecord>("workspaces", (workspace) => workspace.id),
    runWorkspaceViews: factory.create<RunWorkspaceView>("run_workspace_views", (view) => view.id),
    workspaceSnapshots: factory.create<WorkspaceSnapshot>("workspace_snapshots", (snapshot) => snapshot.id),
    workspaceFileOperations: factory.create<WorkspaceFileOperation>("workspace_file_operations", (operation) => operation.id),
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
    memoryRecords: factory.create<MemoryRecord>("memory_records", (record) => record.id),
    memoryProposals: factory.create<MemoryProposalRecord>("memory_proposals", (record) => record.id),
    changeProposals: factory.create<ChangeProposal>("proposal_records", (proposal) => proposal.id),
    releaseRecords: factory.create<ReleaseRecord>("release_records", (release) => release.id),
    idempotencyKeys: factory.create<IdempotencyKeyRecord>("idempotency_keys", (record) => record.id),
    runQueue: factory.create<RunQueueRecord>("run_queue", (record) => record.id),
    workerLeases: factory.create<WorkerLeaseRecord>("worker_leases", (record) => record.id),
    workerHeartbeats: factory.create<WorkerHeartbeatRecord>("worker_heartbeats", (record) => record.id),
    outboxEvents: factory.create<OutboxEventRecord>("outbox_events", (record) => record.id),
    callbackDeliveries: factory.create<CallbackDeliveryRecord>("callback_deliveries", (record) => record.id),
    retentionRecords: factory.create<RetentionRecord>("retention_records", (record) => record.id)
  };
}
