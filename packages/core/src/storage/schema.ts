export type BeeLoopRepositoryTableName =
  | "product_integrations"
  | "agent_packages"
  | "agent_package_versions"
  | "agent_sessions"
  | "agent_runs"
  | "run_permission_boundaries"
  | "tool_definitions"
  | "tool_calls"
  | "permission_decisions"
  | "trace_events"
  | "audit_records";

export type BeeLoopMvpTableName = BeeLoopRepositoryTableName;

export type BeeLoopStorageProfileCoreTableName =
  | BeeLoopRepositoryTableName
  | "agent_session_messages"
  | "agent_session_summaries"
  | "execution_environments"
  | "sandbox_instances"
  | "native_runtime_sessions"
  | "resolved_tools"
  | "business_effect_refs"
  | "memory_records"
  | "release_records"
  | "proposal_records"
  | "artifact_refs"
  | "worker_pools"
  | "runner_workers"
  | "worker_heartbeats"
  | "worker_leases"
  | "run_queue"
  | "outbox_events"
  | "webhook_deliveries"
  | "tenant_settings"
  | "workspace_settings"
  | "package_release_channels"
  | "audit_retention_policies"
  | "storage_locks"
  | "idempotency_keys"
  | "schema_migration_history";

export interface PostgresTableContract {
  readonly name: BeeLoopRepositoryTableName;
  readonly primaryKey: string;
  readonly jsonColumns: readonly string[];
  readonly ownsBusinessData: false;
  readonly implementationStatus: "contract_skeleton";
}

export const beeloopRepositoryTables: readonly PostgresTableContract[] = [
  { name: "product_integrations", primaryKey: "product_id", jsonColumns: ["manifest"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_packages", primaryKey: "package_id", jsonColumns: ["latest_manifest"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_package_versions", primaryKey: "id", jsonColumns: ["manifest", "hashes"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_sessions", primaryKey: "id", jsonColumns: ["package_ref", "metadata"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_runs", primaryKey: "id", jsonColumns: ["package_ref", "input_ref", "metadata"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "run_permission_boundaries", primaryKey: "boundary_id", jsonColumns: ["allowed_tools", "denied_tools", "ask_tools", "confirmation_rules", "sandbox_rules", "verification"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "tool_definitions", primaryKey: "name", jsonColumns: ["definition"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "tool_calls", primaryKey: "id", jsonColumns: ["input", "output", "redactions"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "permission_decisions", primaryKey: "id", jsonColumns: ["details"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "trace_events", primaryKey: "id", jsonColumns: ["payload"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "audit_records", primaryKey: "id", jsonColumns: ["subject", "details"], ownsBusinessData: false, implementationStatus: "contract_skeleton" }
] as const;

export const beeloopMvpPostgresTables = beeloopRepositoryTables;

export const beeloopStorageProfileCoreTables: readonly BeeLoopStorageProfileCoreTableName[] = [
  "product_integrations",
  "agent_packages",
  "agent_package_versions",
  "agent_sessions",
  "agent_session_messages",
  "agent_session_summaries",
  "agent_runs",
  "run_permission_boundaries",
  "execution_environments",
  "sandbox_instances",
  "native_runtime_sessions",
  "resolved_tools",
  "tool_definitions",
  "tool_calls",
  "permission_decisions",
  "business_effect_refs",
  "trace_events",
  "audit_records",
  "memory_records",
  "release_records",
  "proposal_records",
  "artifact_refs"
] as const;

export const sqliteLocalExtensionTables = [
  "local_projects",
  "local_worker_processes",
  "local_worker_heartbeats",
  "opencode_server_refs",
  "opencode_session_refs",
  "studio_layout_state",
  "recent_sessions",
  "terminal_tabs",
  "provider_account_refs",
  "secure_key_refs",
  "local_diagnostics",
  "local_artifact_blobs",
  "local_event_offsets"
] as const;

export const postgresServerExtensionTables: readonly Extract<
  BeeLoopStorageProfileCoreTableName,
  | "worker_pools"
  | "runner_workers"
  | "worker_heartbeats"
  | "worker_leases"
  | "run_queue"
  | "outbox_events"
  | "webhook_deliveries"
  | "tenant_settings"
  | "workspace_settings"
  | "package_release_channels"
  | "audit_retention_policies"
  | "storage_locks"
  | "idempotency_keys"
  | "schema_migration_history"
>[] = [
  "worker_pools",
  "runner_workers",
  "worker_heartbeats",
  "worker_leases",
  "run_queue",
  "outbox_events",
  "webhook_deliveries",
  "tenant_settings",
  "workspace_settings",
  "package_release_channels",
  "audit_retention_policies",
  "storage_locks",
  "idempotency_keys",
  "schema_migration_history"
] as const;

export const storageProfileSchemaIntentPlan = {
  coreTablesSharedBySqliteAndPostgres: true,
  sqliteJsonStrategy: "text_column_json_string",
  postgresJsonStrategy: "jsonb",
  timestampStrategy: {
    sqlite: "iso_text",
    postgres: "timestamptz"
  },
  idempotencyRequiredForExternalCreateRun: true,
  artifactRefsAreFactIndex: true,
  implementationStatus: "contract_skeleton"
} as const;

export const beeloopStorageInvariants = [
  "SQLite and PostgreSQL store BeeLoop harness metadata and redacted execution evidence only",
  "Product business objects stay in Product Backend databases",
  "RunnerWorker and sandbox processes never receive direct storage credentials by default",
  "Tool calls persist permission, trace, and audit evidence before product-visible completion"
] as const;

export const beeloopMvpStorageInvariants = beeloopStorageInvariants;
