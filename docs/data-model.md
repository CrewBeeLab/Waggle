# Data Model

BeeLoop stores Agent infrastructure state, not product business objects. Product Backends own business entities, business authorization, user confirmation, business events, and deterministic writes.

BeeLoop-owned tables are limited to session/run/package/tool/product-integration/product-boundary metadata, trace, audit, optional capability-token carrier metadata, RunnerWorker/environment/sandbox metadata, memory records, proposals, evals, releases, and model provider config metadata. Product business data may appear only as redacted summaries, refs, or policy-approved trace payload summaries.

Phase 1 starts with a raw PostgreSQL migration contract in `packages/core/src/storage/migrations/001_beeloop_v0_5_mvp.sql` and repository contracts in `packages/core/src/storage/repositories.ts`. The first MVP tables are `product_integrations`, `agent_packages`, `agent_package_versions`, `agent_sessions`, `agent_runs`, `run_permission_snapshots`, `tool_definitions`, `tool_calls`, `permission_decisions`, `trace_events`, and `audit_records`.

BeeLoop now defines the Storage Profile Architecture in `docs/storage-profile-architecture.md`. SQLite is the Local Control Plane storage profile for desktop-local and developer-lite; PostgreSQL is the Server Control Plane storage profile for developer-server and server. They share the same core object model and Repository Contract, while distributed worker queue, worker lease, high availability, and enterprise retention remain PostgreSQL server-profile capabilities.
