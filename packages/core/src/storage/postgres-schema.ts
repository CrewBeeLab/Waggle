import {
  defineJsonbColumn,
  definePostgresColumn,
  defineTextColumn,
  defineTimestampColumn,
  renderPostgresMigrationSql,
  type PostgresIndexDefinition,
  type PostgresTableDefinition
} from "./postgres-schema-definition.js";

export type * from "./postgres-schema-definition.js";

const textColumn = defineTextColumn;
const jsonbColumn = defineJsonbColumn;
const timestampColumn = defineTimestampColumn;

export const waggleMvpPostgresTableDefinitions: readonly PostgresTableDefinition[] = [
  {
    name: "product_integrations",
    primaryKey: ["product_id"],
    columns: [
      defineTextColumn("product_id"),
      defineTextColumn("status", false, "'registered'"),
      definePostgresColumn("version", "integer", false, "1"),
      defineJsonbColumn("manifest"),
      defineJsonbColumn("verification", false),
      defineTimestampColumn("created_at"),
      defineTimestampColumn("updated_at")
    ],
    jsonColumns: ["manifest", "verification"],
    ownsBusinessData: false
  },
  {
    name: "provider_installations",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("provider_id"),
      textColumn("provider_version"),
      textColumn("external_system_id"),
      textColumn("tenant_ref", true),
      textColumn("auth_ref", true),
      jsonbColumn("transport"),
      textColumn("status", false, "'pending'"),
      jsonbColumn("health"),
      jsonbColumn("contract_test_result"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["transport", "health", "contract_test_result"],
    ownsBusinessData: false
  },
  {
    name: "projects",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("display_name"),
      textColumn("status", false, "'active'"),
      textColumn("external_provider", true),
      textColumn("external_tenant_ref", true),
      textColumn("external_project_ref", true),
      textColumn("external_ref", true),
      textColumn("default_workspace_id", true),
      jsonbColumn("policy"),
      jsonbColumn("metadata"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["policy", "metadata"],
    ownsBusinessData: false
  },
  {
    name: "project_agent_package_bindings",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("project_id"),
      textColumn("package_id"),
      textColumn("version_range", true),
      definePostgresColumn("enabled", "boolean", false, "true"),
      jsonbColumn("default_for", false, "'[]'::jsonb"),
      jsonbColumn("policy_override"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["default_for", "policy_override"],
    ownsBusinessData: false
  },
  {
    name: "project_capability_bindings",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("project_id"),
      textColumn("provider_id"),
      textColumn("provider_installation_id", true),
      jsonbColumn("capabilities", false, "'[]'::jsonb"),
      textColumn("config_ref", true),
      jsonbColumn("config"),
      jsonbColumn("policy_overrides"),
      textColumn("status", false, "'active'"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["capabilities", "config", "policy_overrides"],
    ownsBusinessData: false
  },
  {
    name: "provider_availability",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("provider_installation_id"),
      jsonbColumn("scope"),
      jsonbColumn("allowed_provider_families", false, "'[]'::jsonb"),
      jsonbColumn("allowed_capabilities", false, "'[]'::jsonb"),
      jsonbColumn("policy_hints"),
      textColumn("status", false, "'active'"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["scope", "allowed_provider_families", "allowed_capabilities", "policy_hints"],
    ownsBusinessData: false
  },
  {
    name: "session_provider_profiles",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("project_id"),
      textColumn("session_id"),
      textColumn("agent_package_id"),
      textColumn("profile_name"),
      jsonbColumn("enabled_optional_tools", false, "'[]'::jsonb"),
      jsonbColumn("enabled_optional_contexts", false, "'[]'::jsonb"),
      jsonbColumn("enabled_optional_callbacks", false, "'[]'::jsonb"),
      textColumn("selected_confirmation_bridge", true),
      jsonbColumn("policy_overrides"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["enabled_optional_tools", "enabled_optional_contexts", "enabled_optional_callbacks", "policy_overrides"],
    ownsBusinessData: false
  },
  {
    name: "filesystem_bindings",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("project_id"),
      textColumn("capability_provider_id", false, "'waggle.filesystem'"),
      textColumn("driver"),
      textColumn("root_ref", true),
      textColumn("canonical_root", true),
      textColumn("state_root_ref"),
      textColumn("access_mode", false, "'staged_write'"),
      textColumn("secret_policy_ref"),
      textColumn("retention_policy_ref"),
      textColumn("status", false, "'active'"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: [],
    ownsBusinessData: false
  },
  {
    name: "workspaces",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("project_id"),
      textColumn("role"),
      textColumn("backend"),
      textColumn("root_uri"),
      textColumn("root_path", true),
      textColumn("canonical_root", true),
      textColumn("state_root"),
      textColumn("lifecycle"),
      textColumn("access_mode"),
      textColumn("status", false, "'active'"),
      jsonbColumn("policy"),
      jsonbColumn("metadata"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["policy", "metadata"],
    ownsBusinessData: false
  },
  {
    name: "run_workspace_views",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("run_id"),
      textColumn("project_id"),
      textColumn("workspace_id"),
      textColumn("root_uri"),
      textColumn("root_path", true),
      textColumn("canonical_root", true),
      textColumn("cwd_uri"),
      textColumn("run_dir"),
      textColumn("scratch_dir"),
      textColumn("artifact_dir"),
      textColumn("patch_dir"),
      textColumn("context_dir"),
      textColumn("snapshot_ref", true),
      textColumn("access_mode"),
      textColumn("overlay_mode"),
      textColumn("policy_hash"),
      timestampColumn("created_at")
    ],
    jsonColumns: [],
    ownsBusinessData: false
  },
  {
    name: "workspace_snapshots",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("project_id"),
      textColumn("workspace_id"),
      textColumn("run_id"),
      textColumn("strategy"),
      textColumn("git_head", true),
      textColumn("dirty_hash", true),
      jsonbColumn("touched_files_before", false, "'[]'::jsonb"),
      timestampColumn("created_at")
    ],
    jsonColumns: ["touched_files_before"],
    ownsBusinessData: false
  },
  {
    name: "workspace_file_operations",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("project_id"),
      textColumn("workspace_id"),
      textColumn("run_id"),
      textColumn("tool_call_id"),
      textColumn("operation"),
      textColumn("path"),
      textColumn("path_hash"),
      textColumn("status"),
      textColumn("before_hash", true),
      textColumn("after_hash", true),
      textColumn("artifact_id", true),
      timestampColumn("created_at")
    ],
    jsonColumns: [],
    ownsBusinessData: false
  },
  {
    name: "agent_packages",
    primaryKey: ["package_id"],
    columns: [
      textColumn("package_id"),
      textColumn("status", false, "'draft'"),
      textColumn("latest_version", true),
      jsonbColumn("latest_manifest"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["latest_manifest"],
    ownsBusinessData: false
  },
  {
    name: "agent_package_versions",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("package_id"),
      textColumn("version"),
      textColumn("status", false, "'draft'"),
      jsonbColumn("manifest"),
      jsonbColumn("hashes"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["manifest", "hashes"],
    ownsBusinessData: false
  },
  {
    name: "agent_sessions",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("product_id"),
      textColumn("product_session_id"),
      textColumn("workspace_id"),
      textColumn("actor_user_id"),
      jsonbColumn("package_ref"),
      textColumn("status", false, "'active'"),
      textColumn("environment_id", true),
      jsonbColumn("metadata"),
      timestampColumn("created_at"),
      timestampColumn("updated_at"),
      timestampColumn("closed_at", true, undefined)
    ],
    jsonColumns: ["package_ref", "metadata"],
    ownsBusinessData: false
  },
  {
    name: "agent_runs",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("session_id"),
      textColumn("product_id"),
      textColumn("workspace_id"),
      textColumn("actor_user_id"),
      jsonbColumn("package_ref"),
      textColumn("status", false, "'created'"),
      textColumn("input_ref", true),
      textColumn("run_permission_boundary_id", true),
      textColumn("worker_id", true),
      jsonbColumn("metadata"),
      timestampColumn("created_at"),
      timestampColumn("updated_at"),
      timestampColumn("completed_at", true, undefined)
    ],
    jsonColumns: ["package_ref", "metadata"],
    ownsBusinessData: false
  },
  {
    name: "run_permission_boundaries",
    primaryKey: ["boundary_id"],
    columns: [
      textColumn("boundary_id"),
      textColumn("run_id"),
      textColumn("session_id"),
      textColumn("package_id"),
      textColumn("product_id"),
      textColumn("workspace_id"),
      textColumn("actor_user_id"),
      textColumn("package_version"),
      textColumn("environment_ref"),
      jsonbColumn("allowed_tools", false, "'[]'::jsonb"),
      jsonbColumn("denied_tools", false, "'[]'::jsonb"),
      jsonbColumn("ask_tools", false, "'[]'::jsonb"),
      jsonbColumn("confirmation_rules", false, "'[]'::jsonb"),
      jsonbColumn("provider_rules"),
      jsonbColumn("sandbox_rules", false, "'[]'::jsonb"),
      definePostgresColumn("audit_required", "boolean", false, "true"),
      textColumn("policy_hash"),
      textColumn("tool_schema_hash", true),
      textColumn("package_hash", true),
      textColumn("boundary_hash", true),
      jsonbColumn("verification"),
      textColumn("status", false, "'active'"),
      timestampColumn("compiled_at"),
      timestampColumn("expires_at"),
      timestampColumn("revoked_at", true, undefined)
    ],
    jsonColumns: ["allowed_tools", "denied_tools", "ask_tools", "confirmation_rules", "provider_rules", "sandbox_rules", "verification"],
    ownsBusinessData: false
  },
  {
    name: "run_provider_surfaces",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("run_id"),
      textColumn("project_id"),
      textColumn("session_id"),
      textColumn("agent_package_id"),
      textColumn("actor_ref"),
      jsonbColumn("provider_installations", false, "'[]'::jsonb"),
      jsonbColumn("tools", false, "'[]'::jsonb"),
      jsonbColumn("contexts", false, "'[]'::jsonb"),
      jsonbColumn("callbacks", false, "'[]'::jsonb"),
      jsonbColumn("confirmations", false, "'[]'::jsonb"),
      textColumn("policy_hash"),
      textColumn("provider_schema_hash"),
      timestampColumn("resolved_at"),
      timestampColumn("expires_at"),
      jsonbColumn("explain", false, "'[]'::jsonb"),
      timestampColumn("created_at")
    ],
    jsonColumns: ["provider_installations", "tools", "contexts", "callbacks", "confirmations", "explain"],
    ownsBusinessData: false
  },
  {
    name: "tool_definitions",
    primaryKey: ["name"],
    columns: [
      textColumn("name"),
      textColumn("namespace"),
      textColumn("version"),
      textColumn("risk_level"),
      textColumn("effect"),
      definePostgresColumn("direct_business_write", "boolean", false, "false"),
      definePostgresColumn("confirmation_required", "boolean", false, "false"),
      jsonbColumn("definition"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["definition"],
    ownsBusinessData: false
  },
  {
    name: "tool_calls",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("run_id"),
      textColumn("session_id"),
      textColumn("package_id"),
      textColumn("tool_name"),
      textColumn("status"),
      jsonbColumn("input"),
      jsonbColumn("output", true, undefined),
      jsonbColumn("redactions"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["input", "output", "redactions"],
    ownsBusinessData: false
  },
  {
    name: "provider_invocation_records",
    primaryKey: ["id"],
    columns: [
      textColumn("id"), textColumn("run_id"), textColumn("tool_call_id"), textColumn("provider_id"), textColumn("provider_installation_id"), textColumn("tool_name"), textColumn("request_id"), textColumn("idempotency_key", true), textColumn("status"), definePostgresColumn("latency_ms", "integer", true), textColumn("input_hash", true), textColumn("output_hash", true), jsonbColumn("redaction_summary"), textColumn("audit_ref", true), timestampColumn("created_at")
    ],
    jsonColumns: ["redaction_summary"],
    ownsBusinessData: false
  },
  {
    name: "context_fetch_records",
    primaryKey: ["id"],
    columns: [
      textColumn("id"), textColumn("run_id"), textColumn("context_fetch_id"), textColumn("provider_id"), textColumn("provider_installation_id"), textColumn("context_key"), textColumn("request_id"), textColumn("status"), textColumn("snapshot_version", true), textColumn("hash", true), textColumn("summary", true), jsonbColumn("redaction_summary"), textColumn("evidence_policy"), timestampColumn("created_at")
    ],
    jsonColumns: ["redaction_summary"],
    ownsBusinessData: false
  },
  {
    name: "permission_decisions",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("run_id"),
      textColumn("tool_call_id", true),
      textColumn("decision"),
      textColumn("reason"),
      jsonbColumn("details"),
      timestampColumn("created_at")
    ],
    jsonColumns: ["details"],
    ownsBusinessData: false
  },
  {
    name: "trace_events",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("run_id"),
      textColumn("type"),
      definePostgresColumn("sequence", "integer"),
      textColumn("actor"),
      jsonbColumn("payload"),
      textColumn("redaction_level"),
      timestampColumn("timestamp")
    ],
    jsonColumns: ["payload"],
    ownsBusinessData: false
  },
  {
    name: "audit_records",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("run_id", true),
      textColumn("actor"),
      textColumn("action"),
      jsonbColumn("subject"),
      jsonbColumn("details"),
      timestampColumn("created_at")
    ],
    jsonColumns: ["subject", "details"],
    ownsBusinessData: false
  },
  {
    name: "idempotency_keys",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("scope"),
      textColumn("key"),
      textColumn("request_hash"),
      textColumn("status", false, "'pending'"),
      textColumn("result_ref", true),
      timestampColumn("expires_at"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: [],
    ownsBusinessData: false
  },
  {
    name: "run_queue",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("run_id"),
      textColumn("session_id"),
      textColumn("product_id"),
      textColumn("workspace_id"),
      textColumn("worker_profile"),
      textColumn("status", false, "'queued'"),
      definePostgresColumn("priority", "integer", false, "0"),
      timestampColumn("available_at"),
      textColumn("lease_id", true),
      definePostgresColumn("attempts", "integer", false, "0"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: [],
    ownsBusinessData: false
  },
  {
    name: "worker_leases",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("worker_id"),
      textColumn("run_id", true),
      textColumn("pool_id"),
      textColumn("status", false, "'active'"),
      timestampColumn("acquired_at"),
      timestampColumn("expires_at"),
      timestampColumn("heartbeat_at"),
      jsonbColumn("metadata")
    ],
    jsonColumns: ["metadata"],
    ownsBusinessData: false
  },
  {
    name: "worker_heartbeats",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("worker_id"),
      textColumn("pool_id"),
      textColumn("status", false, "'healthy'"),
      jsonbColumn("active_run_ids", false, "'[]'::jsonb"),
      jsonbColumn("capacity"),
      timestampColumn("observed_at")
    ],
    jsonColumns: ["active_run_ids", "capacity"],
    ownsBusinessData: false
  },
  {
    name: "outbox_events",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("aggregate_type"),
      textColumn("aggregate_id"),
      textColumn("event_type"),
      jsonbColumn("payload"),
      textColumn("status", false, "'pending'"),
      timestampColumn("available_at"),
      definePostgresColumn("attempts", "integer", false, "0"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["payload"],
    ownsBusinessData: false
  },
  {
    name: "callback_deliveries",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("outbox_event_id"),
      textColumn("product_id"),
      textColumn("run_id", true),
      textColumn("callback_url", true),
      textColumn("status", false, "'pending'"),
      textColumn("idempotency_key"),
      definePostgresColumn("attempts", "integer", false, "0"),
      timestampColumn("next_attempt_at"),
      timestampColumn("created_at"),
      timestampColumn("updated_at"),
      textColumn("last_error", true)
    ],
    jsonColumns: [],
    ownsBusinessData: false
  },
  {
    name: "retention_records",
    primaryKey: ["id"],
    columns: [
      textColumn("id"),
      textColumn("subject_type"),
      textColumn("subject_id"),
      textColumn("retention_class"),
      timestampColumn("delete_after"),
      textColumn("status", false, "'active'"),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: [],
    ownsBusinessData: false
  }
] as const;

export const waggleMvpPostgresIndexDefinitions: readonly PostgresIndexDefinition[] = [
  { name: "idx_product_integrations_status", table: "product_integrations", columns: ["status"] },
  { name: "idx_provider_installations_provider_status", table: "provider_installations", columns: ["provider_id", "status"] },
  { name: "idx_provider_installations_tenant_status", table: "provider_installations", columns: ["provider_id", "tenant_ref", "status"] },
  { name: "idx_projects_external_ref", table: "projects", columns: ["external_provider", "external_ref"], unique: true },
  { name: "idx_projects_status_created", table: "projects", columns: ["status", "created_at"] },
  { name: "idx_project_agent_package_bindings_project", table: "project_agent_package_bindings", columns: ["project_id", "enabled"] },
  { name: "idx_project_agent_package_bindings_package", table: "project_agent_package_bindings", columns: ["package_id"] },
  { name: "idx_project_capability_bindings_project", table: "project_capability_bindings", columns: ["project_id", "status"] },
  { name: "idx_project_capability_bindings_provider", table: "project_capability_bindings", columns: ["provider_id", "status"] },
  { name: "idx_provider_availability_installation_status", table: "provider_availability", columns: ["provider_installation_id", "status"] },
  { name: "idx_session_provider_profiles_session", table: "session_provider_profiles", columns: ["session_id", "agent_package_id"] },
  { name: "idx_filesystem_bindings_project_status", table: "filesystem_bindings", columns: ["project_id", "status"] },
  { name: "idx_workspaces_project_status", table: "workspaces", columns: ["project_id", "status"] },
  { name: "idx_run_workspace_views_run", table: "run_workspace_views", columns: ["run_id"], unique: true },
  { name: "idx_workspace_snapshots_run", table: "workspace_snapshots", columns: ["run_id"] },
  { name: "idx_workspace_file_operations_run", table: "workspace_file_operations", columns: ["run_id", "operation"] },
  { name: "idx_workspace_file_operations_path", table: "workspace_file_operations", columns: ["run_id", "path_hash"] },
  { name: "idx_agent_package_versions_package_version", table: "agent_package_versions", columns: ["package_id", "version"], unique: true },
  { name: "idx_agent_sessions_product_session", table: "agent_sessions", columns: ["product_id", "product_session_id"], unique: true },
  { name: "idx_agent_sessions_workspace_actor", table: "agent_sessions", columns: ["workspace_id", "actor_user_id"] },
  { name: "idx_agent_runs_session_created", table: "agent_runs", columns: ["session_id", "created_at"] },
  { name: "idx_agent_runs_status_created", table: "agent_runs", columns: ["status", "created_at"] },
  { name: "idx_run_provider_surfaces_run", table: "run_provider_surfaces", columns: ["run_id"], unique: true },
  { name: "idx_rpb_run_id", table: "run_permission_boundaries", columns: ["run_id"], unique: true },
  { name: "idx_rpb_session_id", table: "run_permission_boundaries", columns: ["session_id"] },
  { name: "idx_rpb_product_workspace", table: "run_permission_boundaries", columns: ["product_id", "workspace_id"] },
  { name: "idx_rpb_expires_at", table: "run_permission_boundaries", columns: ["expires_at"] },
  { name: "idx_tool_definitions_namespace", table: "tool_definitions", columns: ["namespace"] },
  { name: "idx_tool_calls_run_id", table: "tool_calls", columns: ["run_id"] },
  { name: "idx_tool_calls_tool_name", table: "tool_calls", columns: ["tool_name"] },
  { name: "idx_permission_decisions_run_id", table: "permission_decisions", columns: ["run_id"] },
  { name: "idx_trace_events_run_seq", table: "trace_events", columns: ["run_id", "sequence"], unique: true },
  { name: "idx_trace_events_type", table: "trace_events", columns: ["type"] },
  { name: "idx_audit_records_run_id", table: "audit_records", columns: ["run_id"] },
  { name: "idx_audit_records_actor_created", table: "audit_records", columns: ["actor", "created_at"] },
  { name: "idx_idempotency_keys_scope_key", table: "idempotency_keys", columns: ["scope", "key"], unique: true },
  { name: "idx_idempotency_keys_expires_at", table: "idempotency_keys", columns: ["expires_at"] },
  { name: "idx_run_queue_status_available", table: "run_queue", columns: ["status", "available_at"] },
  { name: "idx_run_queue_run_id", table: "run_queue", columns: ["run_id"], unique: true },
  { name: "idx_worker_leases_worker_status", table: "worker_leases", columns: ["worker_id", "status"] },
  { name: "idx_worker_leases_expires_at", table: "worker_leases", columns: ["expires_at"] },
  { name: "idx_worker_heartbeats_worker_observed", table: "worker_heartbeats", columns: ["worker_id", "observed_at"] },
  { name: "idx_outbox_events_status_available", table: "outbox_events", columns: ["status", "available_at"] },
  { name: "idx_callback_deliveries_status_next", table: "callback_deliveries", columns: ["status", "next_attempt_at"] },
  { name: "idx_callback_deliveries_idempotency", table: "callback_deliveries", columns: ["idempotency_key"], unique: true },
  { name: "idx_retention_records_delete_after", table: "retention_records", columns: ["status", "delete_after"] }
] as const;

export const waggleMvpPostgresRequiredIndexNames = waggleMvpPostgresIndexDefinitions.map((index) => index.name);

export function createWaggleMvpPostgresInitialMigrationSql(): string {
  return renderPostgresMigrationSql(waggleMvpPostgresTableDefinitions, waggleMvpPostgresIndexDefinitions);
}

export const waggleMvpPostgresInitialMigrationSql = createWaggleMvpPostgresInitialMigrationSql();

export const waggleMvpPostgresSchemaContract = {
  dialect: "postgresql",
  tableCount: waggleMvpPostgresTableDefinitions.length,
  indexCount: waggleMvpPostgresIndexDefinitions.length,
  storesProductBusinessObjects: false,
  sequenceInvariantIndex: "idx_trace_events_run_seq"
} as const;
