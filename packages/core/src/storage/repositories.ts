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
  ProductIntegrationManifest,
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
import type { RunTraceEventRepository } from "./run-trace-event-repository.js";
import type { AgentRunStateRepository } from "./agent-run-state-repository.js";

export type { AppendRunTraceEventInput, RunTraceEventQuery, RunTraceEventRepository } from "./run-trace-event-repository.js";
export type { AgentRunStateRepository, AgentRunTerminalTransitionResult } from "./agent-run-state-repository.js";

export type * from "./repository-records.js";
export {
  createInMemoryMvpRepositories,
  createInMemoryRegistryRepositories,
  createInMemoryWaggleRepositories,
  InMemoryRepository
} from "./in-memory-repositories.js";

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

export interface RegistryRepositories {
  readonly productIntegrations: WaggleRepository<ProductIntegrationRegistryRecord>;
  readonly modelProviderConfigs: WaggleRepository<ModelProviderConfig>;
  readonly modelConnections: WaggleRepository<ModelConnection>;
  readonly providerInstallations: WaggleRepository<ProviderInstallation>;
  readonly agentPackages: WaggleRepository<AgentPackageManifest>;
  readonly agentPackageVersions: WaggleRepository<AgentPackageVersion>;
  readonly toolDefinitions: WaggleRepository<ToolDefinition>;
}

export interface ProjectWorkspaceRepositories {
  readonly projects: WaggleRepository<ProjectRecord>;
  readonly projectAgentPackageBindings: WaggleRepository<AgentPackageBinding>;
  readonly projectCapabilityBindings: WaggleRepository<ProjectCapabilityBinding>;
  readonly providerAvailability: WaggleRepository<ProviderAvailability>;
  readonly sessionProviderProfiles: WaggleRepository<SessionProviderProfile>;
  readonly filesystemBindings: WaggleRepository<FileSystemBinding>;
  readonly workspaces: WaggleRepository<WorkspaceRecord>;
  readonly runWorkspaceViews: WaggleRepository<RunWorkspaceView>;
  readonly workspaceSnapshots: WaggleRepository<WorkspaceSnapshot>;
  readonly workspaceDiffSnapshots: WaggleRepository<WorkspaceDiffSnapshot>;
  readonly workspaceFileOperations: WaggleRepository<WorkspaceFileOperation>;
}

export interface RuntimeStateRepositories {
  readonly agentSessions: WaggleRepository<AgentSessionRecord>;
  readonly agentRuns: AgentRunStateRepository;
  readonly runModelSurfaces: WaggleRepository<RunModelSurface>;
  readonly runProviderSurfaces: WaggleRepository<RunProviderSurface>;
  readonly runPermissionBoundaries: WaggleRepository<RunPermissionBoundaryStorageRecord>;
  readonly toolCalls: WaggleRepository<ToolCallRecord>;
  readonly providerInvocationRecords: WaggleRepository<ProviderInvocationRecord>;
  readonly contextFetchRecords: WaggleRepository<ContextFetchRecord>;
  readonly permissionDecisions: WaggleRepository<PermissionDecisionRecord>;
  readonly traceEvents: RunTraceEventRepository;
  readonly auditRecords: WaggleRepository<AuditRecord>;
}

export interface GovernanceRepositories {
  readonly modelProfiles: WaggleRepository<ModelProfile>;
  readonly modelCredentials: WaggleRepository<ModelCredentialRecord>;
  readonly memoryRecords: WaggleRepository<MemoryRecord>;
  readonly memoryProposals: WaggleRepository<MemoryProposalRecord>;
  readonly changeProposals: WaggleRepository<ChangeProposal>;
  readonly releaseRecords: WaggleRepository<ReleaseRecord>;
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

export interface WaggleRepositories extends RegistryRepositories, ProjectWorkspaceRepositories, RuntimeStateRepositories, GovernanceRepositories, CoordinationRepositories {}

export type WaggleMvpRepositories = WaggleRepositories;

export const repositoryMvpImplementationPlan = {
  productionBackend: "postgresql",
  testBackend: "in_memory_repository_contract",
  dependencyInjectionOwner: "control_plane_composition_root",
  runnerDirectStorageAccess: false
} as const;
