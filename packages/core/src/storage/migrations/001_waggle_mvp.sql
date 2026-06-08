-- Waggle MVP metadata schema.
-- Source-aligned with packages/core/src/storage/postgres-schema.ts.
-- This migration stores harness metadata, registry state, permission evidence,
-- trace, and audit records only. Product business objects remain product-owned.

CREATE TABLE IF NOT EXISTS product_integrations (
  product_id text NOT NULL,
  status text NOT NULL DEFAULT 'registered',
  version integer NOT NULL DEFAULT 1,
  manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  verification jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id)
);

CREATE TABLE IF NOT EXISTS provider_installations (
  id text NOT NULL,
  provider_id text NOT NULL,
  provider_version text NOT NULL,
  external_system_id text NOT NULL,
  tenant_ref text,
  auth_ref text,
  transport jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  health jsonb NOT NULL DEFAULT '{}'::jsonb,
  contract_test_result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS projects (
  id text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  external_provider text,
  external_tenant_ref text,
  external_project_ref text,
  external_ref text,
  default_workspace_id text,
  policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS project_agent_package_bindings (
  id text NOT NULL,
  project_id text NOT NULL,
  package_id text NOT NULL,
  version_range text,
  enabled boolean NOT NULL DEFAULT true,
  default_for jsonb NOT NULL DEFAULT '[]'::jsonb,
  policy_override jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS project_capability_bindings (
  id text NOT NULL,
  project_id text NOT NULL,
  provider_id text NOT NULL,
  provider_installation_id text,
  capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  config_ref text,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  policy_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS provider_availability (
  id text NOT NULL,
  provider_installation_id text NOT NULL,
  scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  allowed_provider_families jsonb NOT NULL DEFAULT '[]'::jsonb,
  allowed_capabilities jsonb NOT NULL DEFAULT '[]'::jsonb,
  policy_hints jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS session_provider_profiles (
  id text NOT NULL,
  project_id text NOT NULL,
  session_id text NOT NULL,
  agent_package_id text NOT NULL,
  profile_name text NOT NULL,
  enabled_optional_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled_optional_contexts jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled_optional_callbacks jsonb NOT NULL DEFAULT '[]'::jsonb,
  selected_confirmation_bridge text,
  policy_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS filesystem_bindings (
  id text NOT NULL,
  project_id text NOT NULL,
  capability_provider_id text NOT NULL DEFAULT 'waggle.filesystem',
  driver text NOT NULL,
  root_ref text,
  canonical_root text,
  state_root_ref text NOT NULL,
  access_mode text NOT NULL DEFAULT 'staged_write',
  secret_policy_ref text NOT NULL,
  retention_policy_ref text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS workspaces (
  id text NOT NULL,
  project_id text NOT NULL,
  role text NOT NULL,
  backend text NOT NULL,
  root_uri text NOT NULL,
  root_path text,
  canonical_root text,
  state_root text NOT NULL,
  lifecycle text NOT NULL,
  access_mode text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS run_workspace_views (
  id text NOT NULL,
  run_id text NOT NULL,
  project_id text NOT NULL,
  workspace_id text NOT NULL,
  root_uri text NOT NULL,
  root_path text,
  canonical_root text,
  cwd_uri text NOT NULL,
  run_dir text NOT NULL,
  scratch_dir text NOT NULL,
  artifact_dir text NOT NULL,
  patch_dir text NOT NULL,
  context_dir text NOT NULL,
  snapshot_ref text,
  access_mode text NOT NULL,
  overlay_mode text NOT NULL,
  policy_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS workspace_snapshots (
  id text NOT NULL,
  project_id text NOT NULL,
  workspace_id text NOT NULL,
  run_id text NOT NULL,
  strategy text NOT NULL,
  git_head text,
  dirty_hash text,
  touched_files_before jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS workspace_file_operations (
  id text NOT NULL,
  project_id text NOT NULL,
  workspace_id text NOT NULL,
  run_id text NOT NULL,
  tool_call_id text NOT NULL,
  operation text NOT NULL,
  path text NOT NULL,
  path_hash text NOT NULL,
  status text NOT NULL,
  before_hash text,
  after_hash text,
  artifact_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS agent_packages (
  package_id text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  latest_version text,
  latest_manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (package_id)
);

CREATE TABLE IF NOT EXISTS agent_package_versions (
  id text NOT NULL,
  package_id text NOT NULL,
  version text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS agent_sessions (
  id text NOT NULL,
  product_id text NOT NULL,
  product_session_id text NOT NULL,
  workspace_id text NOT NULL,
  actor_user_id text NOT NULL,
  package_ref jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active',
  environment_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS agent_runs (
  id text NOT NULL,
  session_id text NOT NULL,
  product_id text NOT NULL,
  workspace_id text NOT NULL,
  actor_user_id text NOT NULL,
  package_ref jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'created',
  input_ref text,
  run_permission_boundary_id text,
  worker_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS run_permission_boundaries (
  boundary_id text NOT NULL,
  run_id text NOT NULL,
  session_id text NOT NULL,
  package_id text NOT NULL,
  product_id text NOT NULL,
  workspace_id text NOT NULL,
  actor_user_id text NOT NULL,
  package_version text NOT NULL,
  environment_ref text NOT NULL,
  allowed_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  denied_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  ask_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  confirmation_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  provider_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  sandbox_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  audit_required boolean NOT NULL DEFAULT true,
  policy_hash text NOT NULL,
  tool_schema_hash text,
  package_hash text,
  boundary_hash text,
  verification jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active',
  compiled_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (boundary_id)
);

CREATE TABLE IF NOT EXISTS run_provider_surfaces (
  id text NOT NULL,
  run_id text NOT NULL,
  project_id text NOT NULL,
  session_id text NOT NULL,
  agent_package_id text NOT NULL,
  actor_ref text NOT NULL,
  provider_installations jsonb NOT NULL DEFAULT '[]'::jsonb,
  tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  contexts jsonb NOT NULL DEFAULT '[]'::jsonb,
  callbacks jsonb NOT NULL DEFAULT '[]'::jsonb,
  confirmations jsonb NOT NULL DEFAULT '[]'::jsonb,
  policy_hash text NOT NULL,
  provider_schema_hash text NOT NULL,
  resolved_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now(),
  explain jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS tool_definitions (
  name text NOT NULL,
  namespace text NOT NULL,
  version text NOT NULL,
  risk_level text NOT NULL,
  effect text NOT NULL,
  direct_business_write boolean NOT NULL DEFAULT false,
  confirmation_required boolean NOT NULL DEFAULT false,
  definition jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (name)
);

CREATE TABLE IF NOT EXISTS tool_calls (
  id text NOT NULL,
  run_id text NOT NULL,
  session_id text NOT NULL,
  package_id text NOT NULL,
  tool_name text NOT NULL,
  status text NOT NULL,
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb,
  redactions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS provider_invocation_records (
  id text NOT NULL,
  run_id text NOT NULL,
  tool_call_id text NOT NULL,
  provider_id text NOT NULL,
  provider_installation_id text NOT NULL,
  tool_name text NOT NULL,
  request_id text NOT NULL,
  idempotency_key text,
  status text NOT NULL,
  latency_ms integer,
  input_hash text,
  output_hash text,
  redaction_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  audit_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS context_fetch_records (
  id text NOT NULL,
  run_id text NOT NULL,
  context_fetch_id text NOT NULL,
  provider_id text NOT NULL,
  provider_installation_id text NOT NULL,
  context_key text NOT NULL,
  request_id text NOT NULL,
  status text NOT NULL,
  snapshot_version text,
  hash text,
  summary text,
  redaction_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_policy text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS permission_decisions (
  id text NOT NULL,
  run_id text NOT NULL,
  tool_call_id text,
  decision text NOT NULL,
  reason text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS trace_events (
  id text NOT NULL,
  run_id text NOT NULL,
  type text NOT NULL,
  sequence integer NOT NULL,
  actor text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  redaction_level text NOT NULL,
  timestamp timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS audit_records (
  id text NOT NULL,
  run_id text,
  actor text NOT NULL,
  action text NOT NULL,
  subject jsonb NOT NULL DEFAULT '{}'::jsonb,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id text NOT NULL,
  scope text NOT NULL,
  key text NOT NULL,
  request_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  result_ref text,
  expires_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS run_queue (
  id text NOT NULL,
  run_id text NOT NULL,
  session_id text NOT NULL,
  product_id text NOT NULL,
  workspace_id text NOT NULL,
  worker_profile text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  priority integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_id text,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS worker_leases (
  id text NOT NULL,
  worker_id text NOT NULL,
  run_id text,
  pool_id text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  acquired_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now(),
  heartbeat_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS worker_heartbeats (
  id text NOT NULL,
  worker_id text NOT NULL,
  pool_id text NOT NULL,
  status text NOT NULL DEFAULT 'healthy',
  active_run_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  capacity jsonb NOT NULL DEFAULT '{}'::jsonb,
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id text NOT NULL,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS callback_deliveries (
  id text NOT NULL,
  outbox_event_id text NOT NULL,
  product_id text NOT NULL,
  run_id text,
  callback_url text,
  status text NOT NULL DEFAULT 'pending',
  idempotency_key text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS retention_records (
  id text NOT NULL,
  subject_type text NOT NULL,
  subject_id text NOT NULL,
  retention_class text NOT NULL,
  delete_after timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_product_integrations_status ON product_integrations (status);

CREATE INDEX IF NOT EXISTS idx_provider_installations_provider_status ON provider_installations (provider_id, status);

CREATE INDEX IF NOT EXISTS idx_provider_installations_tenant_status ON provider_installations (provider_id, tenant_ref, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_external_ref ON projects (external_provider, external_ref);

CREATE INDEX IF NOT EXISTS idx_projects_status_created ON projects (status, created_at);

CREATE INDEX IF NOT EXISTS idx_project_agent_package_bindings_project ON project_agent_package_bindings (project_id, enabled);

CREATE INDEX IF NOT EXISTS idx_project_agent_package_bindings_package ON project_agent_package_bindings (package_id);

CREATE INDEX IF NOT EXISTS idx_project_capability_bindings_project ON project_capability_bindings (project_id, status);

CREATE INDEX IF NOT EXISTS idx_project_capability_bindings_provider ON project_capability_bindings (provider_id, status);

CREATE INDEX IF NOT EXISTS idx_provider_availability_installation_status ON provider_availability (provider_installation_id, status);

CREATE INDEX IF NOT EXISTS idx_session_provider_profiles_session ON session_provider_profiles (session_id, agent_package_id);

CREATE INDEX IF NOT EXISTS idx_filesystem_bindings_project_status ON filesystem_bindings (project_id, status);

CREATE INDEX IF NOT EXISTS idx_workspaces_project_status ON workspaces (project_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_run_workspace_views_run ON run_workspace_views (run_id);

CREATE INDEX IF NOT EXISTS idx_workspace_snapshots_run ON workspace_snapshots (run_id);

CREATE INDEX IF NOT EXISTS idx_workspace_file_operations_run ON workspace_file_operations (run_id, operation);

CREATE INDEX IF NOT EXISTS idx_workspace_file_operations_path ON workspace_file_operations (run_id, path_hash);

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_package_versions_package_version ON agent_package_versions (package_id, version);

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_sessions_product_session ON agent_sessions (product_id, product_session_id);

CREATE INDEX IF NOT EXISTS idx_agent_sessions_workspace_actor ON agent_sessions (workspace_id, actor_user_id);

CREATE INDEX IF NOT EXISTS idx_agent_runs_session_created ON agent_runs (session_id, created_at);

CREATE INDEX IF NOT EXISTS idx_agent_runs_status_created ON agent_runs (status, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_run_provider_surfaces_run ON run_provider_surfaces (run_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rpb_run_id ON run_permission_boundaries (run_id);

CREATE INDEX IF NOT EXISTS idx_rpb_session_id ON run_permission_boundaries (session_id);

CREATE INDEX IF NOT EXISTS idx_rpb_product_workspace ON run_permission_boundaries (product_id, workspace_id);

CREATE INDEX IF NOT EXISTS idx_rpb_expires_at ON run_permission_boundaries (expires_at);

CREATE INDEX IF NOT EXISTS idx_tool_definitions_namespace ON tool_definitions (namespace);

CREATE INDEX IF NOT EXISTS idx_tool_calls_run_id ON tool_calls (run_id);

CREATE INDEX IF NOT EXISTS idx_tool_calls_tool_name ON tool_calls (tool_name);

CREATE INDEX IF NOT EXISTS idx_permission_decisions_run_id ON permission_decisions (run_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_trace_events_run_seq ON trace_events (run_id, sequence);

CREATE INDEX IF NOT EXISTS idx_trace_events_type ON trace_events (type);

CREATE INDEX IF NOT EXISTS idx_audit_records_run_id ON audit_records (run_id);

CREATE INDEX IF NOT EXISTS idx_audit_records_actor_created ON audit_records (actor, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_idempotency_keys_scope_key ON idempotency_keys (scope, key);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires_at ON idempotency_keys (expires_at);

CREATE INDEX IF NOT EXISTS idx_run_queue_status_available ON run_queue (status, available_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_run_queue_run_id ON run_queue (run_id);

CREATE INDEX IF NOT EXISTS idx_worker_leases_worker_status ON worker_leases (worker_id, status);

CREATE INDEX IF NOT EXISTS idx_worker_leases_expires_at ON worker_leases (expires_at);

CREATE INDEX IF NOT EXISTS idx_worker_heartbeats_worker_observed ON worker_heartbeats (worker_id, observed_at);

CREATE INDEX IF NOT EXISTS idx_outbox_events_status_available ON outbox_events (status, available_at);

CREATE INDEX IF NOT EXISTS idx_callback_deliveries_status_next ON callback_deliveries (status, next_attempt_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_callback_deliveries_idempotency ON callback_deliveries (idempotency_key);

CREATE INDEX IF NOT EXISTS idx_retention_records_delete_after ON retention_records (status, delete_after);
