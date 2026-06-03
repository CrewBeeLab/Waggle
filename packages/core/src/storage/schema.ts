export type WaggleRepositoryTableName =
  | "product_integrations"
  | "projects"
  | "project_agent_package_bindings"
  | "workspaces"
  | "run_workspace_views"
  | "workspace_snapshots"
  | "workspace_file_operations"
  | "agent_packages"
  | "agent_package_versions"
  | "agent_sessions"
  | "agent_runs"
  | "run_permission_boundaries"
  | "tool_definitions"
  | "tool_calls"
  | "permission_decisions"
  | "trace_events"
  | "audit_records"
  | "idempotency_keys"
  | "run_queue"
  | "worker_leases"
  | "worker_heartbeats"
  | "outbox_events"
  | "callback_deliveries"
  | "retention_records";

export type WaggleMvpTableName = WaggleRepositoryTableName;

export type WaggleStorageProfileCoreTableName =
  | WaggleRepositoryTableName
  | "product_integration_versions"
  | "agent_package_bundles"
  | "agent_package_validation_results"
  | "agent_package_eval_results"
  | "agent_package_releases"
  | "tools"
  | "tool_versions"
  | "tool_registry_entries"
  | "agent_session_messages"
  | "agent_session_summaries"
  | "agent_session_context_refs"
  | "run_inputs"
  | "execution_environments"
  | "sandbox_profiles"
  | "sandbox_instances"
  | "native_runtime_sessions"
  | "resolved_tools"
  | "worker_pools"
  | "runner_workers"
  | "worker_assignments"
  | "business_effect_refs"
  | "confirmation_requests"
  | "business_effect_proposals"
  | "business_effect_records"
  | "run_events"
  | "memory_records"
  | "memory_proposals"
  | "release_records"
  | "proposal_records"
  | "artifact_refs"
  | "worker_heartbeats"
  | "worker_leases"
  | "run_queue"
  | "callback_deliveries"
  | "outbox_events"
  | "webhook_deliveries"
  | "rate_limit_counters"
  | "model_requests"
  | "runtime_adapter_events"
  | "diagnostic_exports"
  | "tenant_settings"
  | "workspace_settings"
  | "package_release_channels"
  | "audit_retention_policies"
  | "storage_locks"
  | "idempotency_keys"
  | "retention_records"
  | "schema_migration_history";

export interface PostgresTableContract {
  readonly name: WaggleRepositoryTableName;
  readonly primaryKey: string;
  readonly jsonColumns: readonly string[];
  readonly ownsBusinessData: false;
  readonly implementationStatus: "contract_skeleton";
}

export const waggleRepositoryTables: readonly PostgresTableContract[] = [
  { name: "product_integrations", primaryKey: "product_id", jsonColumns: ["manifest"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "projects", primaryKey: "id", jsonColumns: ["external", "source", "policy"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "project_agent_package_bindings", primaryKey: "id", jsonColumns: ["default_for", "policy_override"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "workspaces", primaryKey: "id", jsonColumns: ["policy", "metadata"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "run_workspace_views", primaryKey: "id", jsonColumns: [], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "workspace_snapshots", primaryKey: "id", jsonColumns: ["touched_files_before"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "workspace_file_operations", primaryKey: "id", jsonColumns: [], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_packages", primaryKey: "package_id", jsonColumns: ["latest_manifest"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_package_versions", primaryKey: "id", jsonColumns: ["manifest", "hashes"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_sessions", primaryKey: "id", jsonColumns: ["package_ref", "metadata"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "agent_runs", primaryKey: "id", jsonColumns: ["package_ref", "input_ref", "metadata"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "run_permission_boundaries", primaryKey: "boundary_id", jsonColumns: ["allowed_tools", "denied_tools", "ask_tools", "confirmation_rules", "sandbox_rules", "verification"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "tool_definitions", primaryKey: "name", jsonColumns: ["definition"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "tool_calls", primaryKey: "id", jsonColumns: ["input", "output", "redactions"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "permission_decisions", primaryKey: "id", jsonColumns: ["details"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "trace_events", primaryKey: "id", jsonColumns: ["payload"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "audit_records", primaryKey: "id", jsonColumns: ["subject", "details"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "idempotency_keys", primaryKey: "id", jsonColumns: [], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "run_queue", primaryKey: "id", jsonColumns: [], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "worker_leases", primaryKey: "id", jsonColumns: ["metadata"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "worker_heartbeats", primaryKey: "id", jsonColumns: ["active_run_ids", "capacity"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "outbox_events", primaryKey: "id", jsonColumns: ["payload"], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "callback_deliveries", primaryKey: "id", jsonColumns: [], ownsBusinessData: false, implementationStatus: "contract_skeleton" },
  { name: "retention_records", primaryKey: "id", jsonColumns: [], ownsBusinessData: false, implementationStatus: "contract_skeleton" }
] as const;

export const waggleMvpPostgresTables = waggleRepositoryTables;

export const waggleStorageProfileCoreTables: readonly WaggleStorageProfileCoreTableName[] = [
  "product_integrations",
  "product_integration_versions",
  "agent_packages",
  "agent_package_versions",
  "agent_package_bundles",
  "agent_package_validation_results",
  "agent_package_eval_results",
  "agent_package_releases",
  "tools",
  "tool_versions",
  "tool_registry_entries",
  "agent_sessions",
  "agent_session_messages",
  "agent_session_summaries",
  "agent_session_context_refs",
  "agent_runs",
  "run_inputs",
  "run_permission_boundaries",
  "execution_environments",
  "sandbox_profiles",
  "sandbox_instances",
  "native_runtime_sessions",
  "resolved_tools",
  "worker_pools",
  "runner_workers",
  "worker_assignments",
  "tool_definitions",
  "tool_calls",
  "permission_decisions",
  "confirmation_requests",
  "business_effect_proposals",
  "business_effect_records",
  "business_effect_refs",
  "run_events",
  "trace_events",
  "audit_records",
  "memory_records",
  "memory_proposals",
  "release_records",
  "proposal_records",
  "artifact_refs",
  "callback_deliveries",
  "idempotency_keys",
  "rate_limit_counters",
  "model_requests",
  "runtime_adapter_events",
  "diagnostic_exports"
] as const;

export const waggleControlPlaneTables = [
  "product_integrations",
  "product_integration_versions",
  "agent_packages",
  "agent_package_versions",
  "agent_package_releases",
  "agent_sessions",
  "agent_session_messages",
  "agent_session_summaries",
  "agent_runs",
  "run_inputs",
  "run_permission_boundaries",
  "execution_environments",
  "sandbox_profiles",
  "sandbox_instances",
  "native_runtime_sessions",
  "runner_worker_pools",
  "runner_workers",
  "tool_definitions",
  "resolved_tools",
  "tool_calls",
  "permission_decisions",
  "confirmation_requests",
  "business_effect_proposals",
  "business_effect_results",
  "run_events",
  "trace_events",
  "audit_records",
  "memory_records",
  "eval_plans",
  "eval_results",
  "model_configs",
  "release_records",
  "proposal_records"
] as const;

export const waggleRequiredIndexes = [
  "idx_rpb_run_id",
  "idx_rpb_session_id",
  "idx_rpb_product_workspace",
  "idx_tool_calls_run_id",
  "idx_trace_events_run_seq",
  "idx_audit_records_run_id",
  "idx_agent_sessions_product_session"
] as const;

export const runPermissionBoundariesTableContract = {
  table: "run_permission_boundaries",
  primaryKey: "boundary_id",
  foreignKeys: ["run_id", "session_id"],
  jsonColumns: [
    "allowed_tools",
    "ask_tools",
    "denied_tools",
    "confirmation_rules",
    "sandbox_rules",
    "verification"
  ],
  requiredHashes: ["policy_hash", "tool_schema_hash", "package_hash", "boundary_hash"],
  statusValues: ["active", "expired", "revoked"],
  storageRecord: "RunPermissionBoundaryStorageRecord",
  apiProjection: "RunPermissionBoundary"
} as const;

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
  WaggleStorageProfileCoreTableName,
  | "worker_pools"
  | "runner_workers"
  | "worker_heartbeats"
  | "worker_leases"
  | "run_queue"
  | "outbox_events"
  | "callback_deliveries"
  | "webhook_deliveries"
  | "tenant_settings"
  | "workspace_settings"
  | "package_release_channels"
  | "audit_retention_policies"
  | "storage_locks"
  | "idempotency_keys"
  | "retention_records"
  | "schema_migration_history"
>[] = [
  "worker_pools",
  "runner_workers",
  "worker_heartbeats",
  "worker_leases",
  "run_queue",
  "outbox_events",
  "callback_deliveries",
  "webhook_deliveries",
  "tenant_settings",
  "workspace_settings",
  "package_release_channels",
  "audit_retention_policies",
  "storage_locks",
  "idempotency_keys",
  "retention_records",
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

export const waggleStorageInvariants = [
  "SQLite and PostgreSQL store Waggle harness metadata and redacted execution evidence only",
  "Product business objects stay in Product Backend databases",
  "RunnerWorker and sandbox processes never receive direct storage credentials by default",
  "Tool calls persist permission, trace, and audit evidence before product-visible completion"
] as const;

export const waggleMvpStorageInvariants = waggleStorageInvariants;
