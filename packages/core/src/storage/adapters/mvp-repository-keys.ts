import type {
  AgentPackageManifest,
  AgentPackageVersion,
  AgentRunRecord,
  AgentSessionRecord,
  ProductIntegrationManifest,
  RunPermissionSnapshot,
  RunTraceEvent,
  ToolDefinition
} from "@crewbeelab/beeloop-sdk";
import type { AuditRecord, BeeLoopMvpRepositories, BeeLoopRepositories, BeeLoopRepository, PermissionDecisionRecord, ToolCallRecord } from "../repositories.js";

export type RepositoryKeyOf<TEntity> = (entity: TEntity) => string;

export interface RepositorySetFactory {
  create<TEntity>(id: string, keyOf: RepositoryKeyOf<TEntity>): BeeLoopRepository<TEntity>;
}

export type MvpRepositoryFactory = RepositorySetFactory;

export function createRepositorySetWithFactory(factory: RepositorySetFactory): BeeLoopRepositories {
  return {
    productIntegrations: factory.create<ProductIntegrationManifest>("product_integrations", (integration) => integration.productId),
    agentPackages: factory.create<AgentPackageManifest>("agent_packages", (manifest) => manifest.packageId),
    agentPackageVersions: factory.create<AgentPackageVersion>("agent_package_versions", (version) => version.id),
    toolDefinitions: factory.create<ToolDefinition>("tool_definitions", (tool) => tool.name),
    agentSessions: factory.create<AgentSessionRecord>("agent_sessions", (session) => session.id),
    agentRuns: factory.create<AgentRunRecord>("agent_runs", (run) => run.id),
    runPermissionSnapshots: factory.create<RunPermissionSnapshot>("run_permission_snapshots", (snapshot) => snapshot.runId),
    toolCalls: factory.create<ToolCallRecord>("tool_calls", (toolCall) => toolCall.id),
    permissionDecisions: factory.create<PermissionDecisionRecord>("permission_decisions", (decision) => decision.id),
    traceEvents: factory.create<RunTraceEvent>("trace_events", (event) => event.id),
    auditRecords: factory.create<AuditRecord>("audit_records", (record) => record.id)
  };
}

export function createMvpRepositoriesWithFactory(factory: MvpRepositoryFactory): BeeLoopMvpRepositories {
  return createRepositorySetWithFactory(factory);
}
