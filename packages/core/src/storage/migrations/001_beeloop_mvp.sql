-- BeeLoop MVP metadata schema.
-- This migration stores harness metadata, registry state, permission evidence,
-- trace, and audit records only. Product business objects remain product-owned.

CREATE TABLE IF NOT EXISTS product_integrations (
  product_id text PRIMARY KEY,
  version text NOT NULL,
  manifest jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_packages (
  package_id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES product_integrations(product_id),
  display_name text NOT NULL,
  latest_version text NOT NULL,
  latest_manifest jsonb NOT NULL,
  release_status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_package_versions (
  id text PRIMARY KEY,
  package_id text NOT NULL REFERENCES agent_packages(package_id),
  version text NOT NULL,
  product_id text NOT NULL,
  manifest jsonb NOT NULL,
  hashes jsonb NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  UNIQUE (package_id, version)
);

CREATE TABLE IF NOT EXISTS tool_definitions (
  name text PRIMARY KEY,
  product_id text NOT NULL REFERENCES product_integrations(product_id),
  namespace text NOT NULL,
  version text NOT NULL,
  risk_level text NOT NULL,
  effect text NOT NULL,
  definition jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_sessions (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES product_integrations(product_id),
  product_session_id text NOT NULL,
  workspace_id text NOT NULL,
  actor_user_id text NOT NULL,
  package_ref jsonb NOT NULL,
  status text NOT NULL,
  environment_id text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_runs (
  id text PRIMARY KEY,
  session_id text NOT NULL REFERENCES agent_sessions(id),
  product_id text NOT NULL REFERENCES product_integrations(product_id),
  workspace_id text NOT NULL,
  actor_user_id text NOT NULL,
  package_ref jsonb NOT NULL,
  status text NOT NULL,
  input_ref jsonb NOT NULL,
  run_permission_boundary_id text,
  worker_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS run_permission_boundaries (
  boundary_id text PRIMARY KEY,
  run_id text NOT NULL REFERENCES agent_runs(id),
  session_id text NOT NULL REFERENCES agent_sessions(id),
  package_id text NOT NULL,
  package_version text NOT NULL,
  product_id text NOT NULL REFERENCES product_integrations(product_id),
  workspace_id text NOT NULL,
  actor_user_id text NOT NULL,
  environment_ref text NOT NULL,
  allowed_tools jsonb NOT NULL,
  denied_tools jsonb NOT NULL,
  ask_tools jsonb NOT NULL,
  confirmation_rules jsonb NOT NULL,
  sandbox_rules jsonb NOT NULL,
  audit_required boolean NOT NULL,
  policy_hash text NOT NULL,
  compiled_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);

CREATE TABLE IF NOT EXISTS tool_calls (
  id text PRIMARY KEY,
  run_id text NOT NULL REFERENCES agent_runs(id),
  session_id text NOT NULL REFERENCES agent_sessions(id),
  package_id text NOT NULL,
  tool_name text NOT NULL REFERENCES tool_definitions(name),
  status text NOT NULL,
  input jsonb NOT NULL,
  output jsonb,
  redactions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS permission_decisions (
  id text PRIMARY KEY,
  run_id text NOT NULL REFERENCES agent_runs(id),
  tool_call_id text REFERENCES tool_calls(id),
  decision text NOT NULL,
  reason text NOT NULL,
  details jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trace_events (
  id text PRIMARY KEY,
  run_id text NOT NULL REFERENCES agent_runs(id),
  session_id text,
  event_type text NOT NULL,
  sequence integer NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, sequence)
);

CREATE TABLE IF NOT EXISTS audit_records (
  id text PRIMARY KEY,
  run_id text REFERENCES agent_runs(id),
  actor text NOT NULL,
  action text NOT NULL,
  subject jsonb NOT NULL,
  details jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
