import type {
  AgentPackageManifest,
  AgentPackageVersion,
  AgentPackageBinding,
  AgentRunRecord,
  AgentSessionRecord,
  ChangeProposal,
  FileSystemBinding,
  MemoryRecord,
  ModelConnection,
  ModelCredentialRecord,
  ModelProfile,
  ModelProviderConfig,
  ProductIntegrationRegistryRecord,
  ProjectCapabilityBinding,
  ProviderAvailability,
  ProviderInstallation,
  ReleaseRecord,
  ProjectRecord,
  RunProviderSurface,
  RunModelSurface,
  RunWorkspaceView,
  RunTraceEvent,
  SessionProviderProfile,
  ToolDefinition,
  WorkspaceFileOperation,
  WorkspaceDiffSnapshot,
  WorkspaceRecord,
  WorkspaceSnapshot
} from "@crewbeelab/waggle-protocol";
import type {
  AuditRecord,
  CallbackDeliveryRecord,
  ContextFetchRecord,
  IdempotencyKeyRecord,
  MemoryProposalRecord,
  OutboxEventRecord,
  PermissionDecisionRecord,
  ProviderInvocationRecord,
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
import { SequentialRunTraceEventRepository, type RunTraceEventRepository } from "./run-trace-event-repository.js";
import { SequentialAgentRunStateRepository, type AgentRunStateRepository } from "./agent-run-state-repository.js";

export type RepositoryKeyOf<TEntity> = (entity: TEntity) => string;

export interface RepositorySetFactory {
  create<TEntity>(id: string, keyOf: RepositoryKeyOf<TEntity>): WaggleRepository<TEntity>;
  createAgentRuns?(id: string, keyOf: RepositoryKeyOf<AgentRunRecord>): AgentRunStateRepository;
  createRunTraceEvents?(id: string, keyOf: RepositoryKeyOf<RunTraceEvent>): RunTraceEventRepository;
}

export function createRepositorySetWithFactory(factory: RepositorySetFactory): WaggleRepositories {
  const traceEventKey = (event: RunTraceEvent) => event.id;
  const traceEvents = factory.createRunTraceEvents?.("trace_events", traceEventKey)
    ?? new SequentialRunTraceEventRepository(factory.create<RunTraceEvent>("trace_events", traceEventKey));
  const agentRunKey = (run: AgentRunRecord) => run.id;
  const agentRuns = factory.createAgentRuns?.("agent_runs", agentRunKey)
    ?? new SequentialAgentRunStateRepository(factory.create<AgentRunRecord>("agent_runs", agentRunKey));
  return {
    productIntegrations: factory.create<ProductIntegrationRegistryRecord>("product_integrations", (integration) => integration.productId),
    modelProviderConfigs: factory.create<ModelProviderConfig>("model_provider_configs", (provider) => provider.id),
    modelConnections: factory.create<ModelConnection>("model_connections", (connection) => connection.id),
    providerInstallations: factory.create<ProviderInstallation>("provider_installations", (installation) => installation.id),
    projects: factory.create<ProjectRecord>("projects", (project) => project.id),
    projectAgentPackageBindings: factory.create<AgentPackageBinding>("project_agent_package_bindings", (binding) => binding.id),
    projectCapabilityBindings: factory.create<ProjectCapabilityBinding>("project_capability_bindings", (binding) => binding.id),
    providerAvailability: factory.create<ProviderAvailability>("provider_availability", (availability) => availability.id),
    sessionProviderProfiles: factory.create<SessionProviderProfile>("session_provider_profiles", (profile) => profile.id),
    filesystemBindings: factory.create<FileSystemBinding>("filesystem_bindings", (binding) => binding.id),
    workspaces: factory.create<WorkspaceRecord>("workspaces", (workspace) => workspace.id),
    runWorkspaceViews: factory.create<RunWorkspaceView>("run_workspace_views", (view) => view.id),
    workspaceSnapshots: factory.create<WorkspaceSnapshot>("workspace_snapshots", (snapshot) => snapshot.id),
    workspaceDiffSnapshots: factory.create<WorkspaceDiffSnapshot>("workspace_diff_snapshots", (snapshot) => snapshot.id),
    workspaceFileOperations: factory.create<WorkspaceFileOperation>("workspace_file_operations", (operation) => operation.id),
    agentPackages: factory.create<AgentPackageManifest>("agent_packages", (manifest) => manifest.packageId),
    agentPackageVersions: factory.create<AgentPackageVersion>("agent_package_versions", (version) => version.id),
    toolDefinitions: factory.create<ToolDefinition>("tool_definitions", (tool) => tool.name),
    agentSessions: factory.create<AgentSessionRecord>("agent_sessions", (session) => session.id),
    agentRuns,
    runModelSurfaces: factory.create<RunModelSurface>("run_model_surfaces", (surface) => surface.id),
    runProviderSurfaces: factory.create<RunProviderSurface>("run_provider_surfaces", (surface) => surface.id),
    runPermissionBoundaries: factory.create<RunPermissionBoundaryStorageRecord>("run_permission_boundaries", (boundary) => boundary.boundaryId),
    toolCalls: factory.create<ToolCallRecord>("tool_calls", (toolCall) => toolCall.id),
    providerInvocationRecords: factory.create<ProviderInvocationRecord>("provider_invocation_records", (record) => record.id),
    contextFetchRecords: factory.create<ContextFetchRecord>("context_fetch_records", (record) => record.id),
    permissionDecisions: factory.create<PermissionDecisionRecord>("permission_decisions", (decision) => decision.id),
    traceEvents,
    auditRecords: factory.create<AuditRecord>("audit_records", (record) => record.id),
    modelProfiles: factory.create<ModelProfile>("model_profiles", (profile) => profile.id),
    modelCredentials: factory.create<ModelCredentialRecord>("model_credentials", (record) => record.id),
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
