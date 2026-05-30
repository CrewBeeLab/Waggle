export type PostgresColumnType = "text" | "integer" | "boolean" | "jsonb" | "timestamptz";

export interface PostgresColumnDefinition {
  readonly name: string;
  readonly type: PostgresColumnType;
  readonly nullable: boolean;
  readonly defaultSql?: string;
}

export interface PostgresIndexDefinition {
  readonly name: string;
  readonly table: string;
  readonly columns: readonly string[];
  readonly unique?: boolean;
}

export interface PostgresTableDefinition {
  readonly name: string;
  readonly primaryKey: readonly string[];
  readonly columns: readonly PostgresColumnDefinition[];
  readonly jsonColumns: readonly string[];
  readonly ownsBusinessData: false;
}

function textColumn(name: string, nullable = false, defaultSql?: string): PostgresColumnDefinition {
  return column(name, "text", nullable, defaultSql);
}

function jsonbColumn(name: string, nullable = false, defaultSql?: string): PostgresColumnDefinition {
  return column(name, "jsonb", nullable, defaultSql ?? (nullable ? undefined : "'{}'::jsonb"));
}

function timestampColumn(name: string, nullable = false, defaultSql?: string): PostgresColumnDefinition {
  return column(name, "timestamptz", nullable, defaultSql ?? (nullable ? undefined : "now()"));
}

function column(name: string, type: PostgresColumnType, nullable = false, defaultSql?: string): PostgresColumnDefinition {
  return { name, type, nullable, ...(defaultSql === undefined ? {} : { defaultSql }) };
}

export const waggleMvpPostgresTableDefinitions: readonly PostgresTableDefinition[] = [
  {
    name: "product_integrations",
    primaryKey: ["product_id"],
    columns: [
      textColumn("product_id"),
      textColumn("status", false, "'registered'"),
      column("version", "integer", false, "1"),
      jsonbColumn("manifest"),
      jsonbColumn("verification", false),
      timestampColumn("created_at"),
      timestampColumn("updated_at")
    ],
    jsonColumns: ["manifest", "verification"],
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
      jsonbColumn("sandbox_rules", false, "'[]'::jsonb"),
      column("audit_required", "boolean", false, "true"),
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
    jsonColumns: ["allowed_tools", "denied_tools", "ask_tools", "confirmation_rules", "sandbox_rules", "verification"],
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
      column("direct_business_write", "boolean", false, "false"),
      column("confirmation_required", "boolean", false, "false"),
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
      column("sequence", "integer"),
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
      column("priority", "integer", false, "0"),
      timestampColumn("available_at"),
      textColumn("lease_id", true),
      column("attempts", "integer", false, "0"),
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
      column("attempts", "integer", false, "0"),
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
      column("attempts", "integer", false, "0"),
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
  { name: "idx_agent_package_versions_package_version", table: "agent_package_versions", columns: ["package_id", "version"], unique: true },
  { name: "idx_agent_sessions_product_session", table: "agent_sessions", columns: ["product_id", "product_session_id"], unique: true },
  { name: "idx_agent_sessions_workspace_actor", table: "agent_sessions", columns: ["workspace_id", "actor_user_id"] },
  { name: "idx_agent_runs_session_created", table: "agent_runs", columns: ["session_id", "created_at"] },
  { name: "idx_agent_runs_status_created", table: "agent_runs", columns: ["status", "created_at"] },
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

function renderColumnSql(columnDefinition: PostgresColumnDefinition): string {
  const nullableSql = columnDefinition.nullable ? "" : " NOT NULL";
  const defaultSql = columnDefinition.defaultSql === undefined ? "" : ` DEFAULT ${columnDefinition.defaultSql}`;
  return `  ${columnDefinition.name} ${columnDefinition.type}${nullableSql}${defaultSql}`;
}

function renderTableSql(tableDefinition: PostgresTableDefinition): string {
  const columnSql = tableDefinition.columns.map(renderColumnSql);
  const primaryKeySql = `  PRIMARY KEY (${tableDefinition.primaryKey.join(", ")})`;
  return `CREATE TABLE IF NOT EXISTS ${tableDefinition.name} (\n${[...columnSql, primaryKeySql].join(",\n")}\n);`;
}

function renderIndexSql(indexDefinition: PostgresIndexDefinition): string {
  const uniqueSql = indexDefinition.unique === true ? "UNIQUE " : "";
  return `CREATE ${uniqueSql}INDEX IF NOT EXISTS ${indexDefinition.name} ON ${indexDefinition.table} (${indexDefinition.columns.join(", ")});`;
}

export function createWaggleMvpPostgresInitialMigrationSql(): string {
  return [
    ...waggleMvpPostgresTableDefinitions.map(renderTableSql),
    ...waggleMvpPostgresIndexDefinitions.map(renderIndexSql)
  ].join("\n\n");
}

export const waggleMvpPostgresInitialMigrationSql = createWaggleMvpPostgresInitialMigrationSql();

export const waggleMvpPostgresSchemaContract = {
  dialect: "postgresql",
  tableCount: waggleMvpPostgresTableDefinitions.length,
  indexCount: waggleMvpPostgresIndexDefinitions.length,
  storesProductBusinessObjects: false,
  sequenceInvariantIndex: "idx_trace_events_run_seq",
  implementationStatus: "schema_contract"
} as const;
