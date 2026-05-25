import type {
  AgentPackageManifest,
  AgentPackageVersion,
  AgentRunRecord,
  AgentSessionRecord,
  JsonObject,
  ProductIntegrationManifest,
  RunPermissionBoundary,
  RunTraceEvent,
  ToolDefinition
} from "@crewbeelab/beeloop-sdk";

export interface RepositoryOperationResult {
  readonly id: string;
  readonly status: "created" | "updated" | "deleted" | "found" | "not_found";
}

export type BeeLoopRepositoryStatus = RepositoryOperationResult["status"];

export interface BeeLoopRepository<TEntity> {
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

export interface RegistryRepositories {
  readonly productIntegrations: BeeLoopRepository<ProductIntegrationManifest>;
  readonly agentPackages: BeeLoopRepository<AgentPackageManifest>;
  readonly agentPackageVersions: BeeLoopRepository<AgentPackageVersion>;
  readonly toolDefinitions: BeeLoopRepository<ToolDefinition>;
}

export interface RuntimeStateRepositories {
  readonly agentSessions: BeeLoopRepository<AgentSessionRecord>;
  readonly agentRuns: BeeLoopRepository<AgentRunRecord>;
  readonly runPermissionBoundaries: BeeLoopRepository<RunPermissionBoundary>;
  readonly toolCalls: BeeLoopRepository<ToolCallRecord>;
  readonly permissionDecisions: BeeLoopRepository<PermissionDecisionRecord>;
  readonly traceEvents: BeeLoopRepository<RunTraceEvent>;
  readonly auditRecords: BeeLoopRepository<AuditRecord>;
}

export interface BeeLoopRepositories extends RegistryRepositories, RuntimeStateRepositories {}

export type BeeLoopMvpRepositories = BeeLoopRepositories;

export class InMemoryRepository<TEntity> implements BeeLoopRepository<TEntity> {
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
    const status: BeeLoopRepositoryStatus = this.#records.has(id) ? "updated" : "created";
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

export function createInMemoryBeeLoopRepositories(): BeeLoopRepositories {
  return {
    ...createInMemoryRegistryRepositories(),
    agentSessions: new InMemoryRepository<AgentSessionRecord>("agent_sessions", (session) => session.id),
    agentRuns: new InMemoryRepository<AgentRunRecord>("agent_runs", (run) => run.id),
    runPermissionBoundaries: new InMemoryRepository<RunPermissionBoundary>("run_permission_boundaries", (boundary) => boundary.boundaryId),
    toolCalls: new InMemoryRepository<ToolCallRecord>("tool_calls", (toolCall) => toolCall.id),
    permissionDecisions: new InMemoryRepository<PermissionDecisionRecord>("permission_decisions", (decision) => decision.id),
    traceEvents: new InMemoryRepository<RunTraceEvent>("trace_events", (event) => event.id),
    auditRecords: new InMemoryRepository<AuditRecord>("audit_records", (record) => record.id)
  };
}

export function createInMemoryMvpRepositories(): BeeLoopMvpRepositories {
  return createInMemoryBeeLoopRepositories();
}

export const repositoryMvpImplementationPlan = {
  productionBackend: "postgresql",
  testBackend: "in_memory_repository_contract",
  dependencyInjectionOwner: "control_plane_composition_root",
  runnerDirectStorageAccess: false,
  implementationStatus: "contract_skeleton"
} as const;
