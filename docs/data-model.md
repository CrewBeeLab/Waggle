# Data Model

Waggle stores Agent infrastructure state, not product business objects. Product Backends own business entities, business authorization, user confirmation, business events, and deterministic writes.

Waggle-owned tables are limited to session/run/package/tool/ProductIntegration metadata, trace, audit, required RunPermissionBoundary metadata, RunnerWorker/environment/sandbox metadata, memory records, proposals, evals, releases, and model provider config metadata. Product business data may appear only as redacted summaries, refs, or policy-approved trace payload summaries.

Phase 1 starts with a raw PostgreSQL migration contract in `packages/core/src/storage/migrations/001_waggle_mvp.sql` and repository contracts in `packages/core/src/storage/repositories.ts`. The first executable skeleton tables are `product_integrations`, `agent_packages`, `agent_package_versions`, `agent_sessions`, `agent_runs`, `run_permission_boundaries`, `tool_definitions`, `tool_calls`, `permission_decisions`, `trace_events`, and `audit_records`.

The MVP PRD v1.0 production target is broader and is tracked in `docs/mvp-prd.md`: product integration versions, package bundles/validation/eval/release records, tools/tool versions/registry entries, session messages/summaries/context refs, run inputs/events, execution environments, sandbox profiles/instances, native runtime sessions, worker pools/workers/assignments, confirmation requests, business effect proposals/records, memory proposals, callback deliveries, idempotency keys, rate limit counters, model requests, runtime adapter events, and diagnostic exports. These are contract targets until their repositories and migrations are implemented.

Waggle now defines the Storage Profile Architecture in `docs/storage-profile-architecture.md`. SQLite is the Local Control Plane storage profile for desktop-local and developer-lite; PostgreSQL is the Server Control Plane storage profile for developer-server and server. They share the same core object model and Repository Contract, while distributed worker queue, worker lease, high availability, and enterprise retention remain PostgreSQL server-profile capabilities.
