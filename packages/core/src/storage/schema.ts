export type WaggleRepositoryTableName =
  | "product_integrations"
  | "provider_installations"
  | "projects"
  | "project_agent_package_bindings"
  | "project_capability_bindings"
  | "provider_availability"
  | "session_provider_profiles"
  | "filesystem_bindings"
  | "workspaces"
  | "run_workspace_views"
  | "workspace_snapshots"
  | "workspace_file_operations"
  | "agent_packages"
  | "agent_package_versions"
  | "agent_sessions"
  | "agent_runs"
  | "run_provider_surfaces"
  | "run_permission_boundaries"
  | "tool_definitions"
  | "tool_calls"
  | "provider_invocation_records"
  | "context_fetch_records"
  | "permission_decisions"
  | "trace_events"
  | "audit_records"
  | "memory_records"
  | "memory_proposals"
  | "proposal_records"
  | "release_records"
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
}

export const waggleRepositoryTables: readonly PostgresTableContract[] = [
  { name: "product_integrations", primaryKey: "product_id", jsonColumns: ["manifest"], ownsBusinessData: false },
  { name: "provider_installations", primaryKey: "id", jsonColumns: ["transport", "health", "contract_test_result"], ownsBusinessData: false },
  { name: "projects", primaryKey: "id", jsonColumns: ["policy", "metadata"], ownsBusinessData: false },
  { name: "project_agent_package_bindings", primaryKey: "id", jsonColumns: ["default_for", "policy_override"], ownsBusinessData: false },
  { name: "project_capability_bindings", primaryKey: "id", jsonColumns: ["capabilities", "config", "policy_overrides"], ownsBusinessData: false },
  { name: "provider_availability", primaryKey: "id", jsonColumns: ["scope", "allowed_provider_families", "allowed_capabilities", "policy_hints"], ownsBusinessData: false },
  { name: "session_provider_profiles", primaryKey: "id", jsonColumns: ["enabled_optional_tools", "enabled_optional_contexts", "enabled_optional_callbacks", "policy_overrides"], ownsBusinessData: false },
  { name: "filesystem_bindings", primaryKey: "id", jsonColumns: [], ownsBusinessData: false },
  { name: "workspaces", primaryKey: "id", jsonColumns: ["policy", "metadata"], ownsBusinessData: false },
  { name: "run_workspace_views", primaryKey: "id", jsonColumns: [], ownsBusinessData: false },
  { name: "workspace_snapshots", primaryKey: "id", jsonColumns: ["touched_files_before"], ownsBusinessData: false },
  { name: "workspace_file_operations", primaryKey: "id", jsonColumns: [], ownsBusinessData: false },
  { name: "agent_packages", primaryKey: "package_id", jsonColumns: ["latest_manifest"], ownsBusinessData: false },
  { name: "agent_package_versions", primaryKey: "id", jsonColumns: ["manifest", "hashes"], ownsBusinessData: false },
  { name: "agent_sessions", primaryKey: "id", jsonColumns: ["package_ref", "metadata"], ownsBusinessData: false },
  { name: "agent_runs", primaryKey: "id", jsonColumns: ["package_ref", "input_ref", "metadata"], ownsBusinessData: false },
  { name: "run_provider_surfaces", primaryKey: "id", jsonColumns: ["provider_installations", "tools", "contexts", "callbacks", "confirmations", "explain"], ownsBusinessData: false },
  { name: "run_permission_boundaries", primaryKey: "boundary_id", jsonColumns: ["allowed_tools", "denied_tools", "ask_tools", "confirmation_rules", "provider_rules", "sandbox_rules", "verification"], ownsBusinessData: false },
  { name: "tool_definitions", primaryKey: "name", jsonColumns: ["definition"], ownsBusinessData: false },
  { name: "tool_calls", primaryKey: "id", jsonColumns: ["input", "output", "redactions"], ownsBusinessData: false },
  { name: "provider_invocation_records", primaryKey: "id", jsonColumns: ["redaction_summary"], ownsBusinessData: false },
  { name: "context_fetch_records", primaryKey: "id", jsonColumns: ["redaction_summary"], ownsBusinessData: false },
  { name: "permission_decisions", primaryKey: "id", jsonColumns: ["details"], ownsBusinessData: false },
  { name: "trace_events", primaryKey: "id", jsonColumns: ["payload"], ownsBusinessData: false },
  { name: "audit_records", primaryKey: "id", jsonColumns: ["subject", "details"], ownsBusinessData: false },
  { name: "memory_records", primaryKey: "id", jsonColumns: ["access_policy"], ownsBusinessData: false },
  { name: "memory_proposals", primaryKey: "id", jsonColumns: ["proposed_memory"], ownsBusinessData: false },
  { name: "proposal_records", primaryKey: "id", jsonColumns: ["diff"], ownsBusinessData: false },
  { name: "release_records", primaryKey: "id", jsonColumns: ["evidence"], ownsBusinessData: false },
  { name: "idempotency_keys", primaryKey: "id", jsonColumns: [], ownsBusinessData: false },
  { name: "run_queue", primaryKey: "id", jsonColumns: [], ownsBusinessData: false },
  { name: "worker_leases", primaryKey: "id", jsonColumns: ["metadata"], ownsBusinessData: false },
  { name: "worker_heartbeats", primaryKey: "id", jsonColumns: ["active_run_ids", "capacity"], ownsBusinessData: false },
  { name: "outbox_events", primaryKey: "id", jsonColumns: ["payload"], ownsBusinessData: false },
  { name: "callback_deliveries", primaryKey: "id", jsonColumns: [], ownsBusinessData: false },
  { name: "retention_records", primaryKey: "id", jsonColumns: [], ownsBusinessData: false }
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
    "provider_rules",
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
  artifactRefsAreFactIndex: true
} as const;

export const waggleStorageInvariants = [
  "SQLite and PostgreSQL store Waggle harness metadata and redacted execution evidence only",
  "Product business objects stay in Product Backend databases",
  "RunnerWorker and sandbox processes never receive direct storage credentials by default",
  "Tool calls persist permission, trace, and audit evidence before product-visible completion"
] as const;

export const waggleMvpStorageInvariants = waggleStorageInvariants;
