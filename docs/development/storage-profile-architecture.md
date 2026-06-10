# Waggle Storage Profile Architecture

Waggle supports SQLite and PostgreSQL as first-class storage backends. The database driver is selected explicitly with `WAGGLE_STORAGE_DRIVER=sqlite|postgres` and is independent from Desktop, Server, development, or release deployment shape. Both backends share the core Waggle object model, Repository Contract, API semantics, and runtime chain, but concurrency, multi-instance, and enterprise operations capabilities are separated by Storage Capability Level rather than promised as identical.

## 1. Final decision

Waggle does not split into `waggle-sqlite` and `waggle-postgres` code branches. It remains one codebase, one Waggle Core, one SDK/API/object model, one Storage Port / Repository Contract, and two selectable storage drivers.

```text
WAGGLE_PROFILE        -> deployment/runtime scenario
WAGGLE_STORAGE_DRIVER -> sqlite | postgres fact ledger

desktop-local    + sqlite   OK
desktop-local    + postgres OK
developer-lite   + sqlite   OK
developer-lite   + postgres OK
developer-server + sqlite   OK
developer-server + postgres OK
server           + sqlite   OK
server           + postgres OK
```

The shared contract covers ProductIntegration, AgentPackage, AgentSession, AgentRun, RunPermissionBoundary, ToolCall, PermissionDecision, Trace, Audit, Memory, Proposal, Release, and Artifact references. The capability contract intentionally does not equalize multi-process writing, distributed worker queue, high availability, tenant isolation, or enterprise retention.

## 2. Storage Capability Level

| Level | Backend | Role | Guarantees | Non-goals |
| --- | --- | --- | --- | --- |
| 0 | InMemory | Tests, examples, contract harness | no durability; fast repository tests | recovery, concurrency, production use |
| 1 | SQLite | Local Control Plane | complete local session/run/message/tool/permission/trace/audit persistence; local queue/outbox; single-writer durability | multi-machine sharing, multi-control-plane instances, distributed worker queue, HA |
| 2 | PostgreSQL | Server Control Plane | multi-product, multi-workspace, multi-session, multi-worker, distributed run queue, worker lease, outbox, webhook delivery, audit, release/rollback | desktop zero-config simplicity |

SQLite is not a low-grade PostgreSQL. It is the embedded/single-node backend. PostgreSQL is the networked/distributed backend. Either can be selected for any deployment profile; the selected driver determines the operational capability level.

## 3. Configuration contract

SQLite configuration:

```yaml
profile: developer-lite
storage:
  driver: sqlite
  sqlite:
    file: ~/.crewbeestudio/waggle.local.db
    wal: true
    busyTimeoutMs: 5000
    checkpoint:
      mode: passive
      intervalMs: 30000
```

PostgreSQL configuration:

```yaml
profile: server
storage:
  driver: postgres
  postgres:
    url: ${WAGGLE_DATABASE_URL}
    pool:
      min: 2
      max: 20
    statementTimeoutMs: 30000
    idleInTransactionSessionTimeoutMs: 30000
```

Environment variables:

```text
WAGGLE_PROFILE
WAGGLE_STORAGE_DRIVER
WAGGLE_SQLITE_FILE
WAGGLE_DATABASE_URL
```

Startup validation is fail-closed by driver, not by Desktop/Server profile. `sqlite` requires a SQLite config and single-writer boundary. `postgres` requires a PostgreSQL config and `WAGGLE_DATABASE_URL`. The profile does not force the database driver.

## 4. Shared core data model

SQLite and PostgreSQL both implement the same core table intent:

```text
product_integrations
agent_packages
agent_package_versions
agent_sessions
agent_session_messages
agent_session_summaries
agent_runs
run_permission_boundaries
execution_environments
sandbox_instances
native_runtime_sessions
resolved_tools
permission_decisions
business_effect_refs
trace_events
audit_records
memory_records
release_records
proposal_records
artifact_refs
```

SQLite stores JSON as text containing JSON strings and timestamps as ISO text. PostgreSQL stores JSON as `jsonb` and timestamps as `timestamptz`. Repository contracts expose typed objects so database-specific representation does not leak into Core.

## 5. SQLite Local implementation rules

SQLite local profile must use a single-writer boundary.

```text
Renderer: no direct database writes
Worker: no direct database writes
Extension: no direct database writes
LocalStorageService / local sidecar: owns SQLite write connection
```

Recommended initialization:

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;
```

Large tool output, terminal output, large diffs, long transcripts, and artifacts should use `artifact_refs` plus a local artifact store. Hot tables store refs, hashes, byte sizes, redacted previews, summaries, and metadata.

SQLite may implement local `run_queue`, local `worker_state`, and local `outbox`, but only as single-machine, single-writer capabilities. It does not promise distributed queue behavior.

## 6. PostgreSQL Server implementation rules

PostgreSQL server profile owns distributed coordination surfaces:

```text
worker_pools
runner_workers
worker_heartbeats
worker_leases
run_queue
outbox_events
webhook_deliveries
workspace_settings
package_release_channels
audit_retention_policies
storage_locks
idempotency_keys
schema_migration_history
```

`run_queue` and `worker_leases` are server profile capabilities. PostgreSQL may use `SELECT ... FOR UPDATE SKIP LOCKED` for concurrent workers, and advisory locks for migration, package release, session compaction, or workspace-level operations. Advisory locks are not business state; table rows remain the source of truth.

## 7. API and Dev Console impact

Database differences are not exposed through product APIs. The storage capability surface is exposed through a system API contract:

```http
GET /waggle/v1/system/storage
```

The response reports profile, driver, capability level, worker lease mode, run queue mode, outbox mode, and HA/multi-instance support. Dev Console should display storage profile, migration version, queue mode, outbox mode, artifact store, SQLite WAL/checkpoint status, or PostgreSQL pool/queue depth depending on profile.

## 8. Migration and export/import

SQLite and PostgreSQL use separate migrations with the same schema intent:

```text
packages/core/src/storage/adapters/sqlite/migrations/
packages/core/src/storage/adapters/postgres/migrations/
```

Early Waggle does not promise hot database switching, bidirectional sync, or automatic continuation of the same running session across databases. Supported paths are export/import and diagnostics bundles:

```text
waggle export --profile desktop-local --out waggle-export.bundle
waggle import --profile server --in waggle-export.bundle
```

## 9. Robustness and fail-closed rules

Storage failures must not silently weaken permission enforcement.

```text
cannot write trace -> fail run
cannot write permission decision -> deny tool call
cannot write audit for high-risk operation -> fail operation
cannot compile RunPermissionBoundary -> fail run
cannot read package policy -> fail run
cannot validate migration version -> fail startup
```

External create-run calls must use idempotency keys. Tool retries and webhook retries must be idempotent.

## 10. Secrets boundary

Desktop SQLite stores provider account metadata, key refs, selected model, and local settings metadata. Real provider API keys, OpenCode server passwords, and Waggle tokens belong in OS secure storage / keychain. Server PostgreSQL stores credential refs and rotation metadata; real product service tokens, HMAC keys, and model provider keys belong in the server secret store.

RunnerWorker, RuntimeAdapter, model, and AgentPackage must not hold product service credentials. Product credentials are injected only inside Tool Proxy / Control Plane controlled boundaries.

## 11. Implementation roadmap

```text
Phase 0: StorageAdapter, StorageCapabilities, Repository Contract, Transaction Contract, schema intent.
Phase 1: SQLite adapter using Node `node:sqlite`, migrations, LocalStorageService single writer, artifact_refs, local artifact store.
Phase 2: PostgreSQL adapter using `pg`, migrations, run_queue, worker_leases, outbox_events, webhook_deliveries.
Phase 3: cross-storage semantic tests and capability matrix API.
Phase 4: export/import and diagnostics bundles.
Phase 5: backup/restore, retention, queue/outbox reapers, optional Redis, optional S3/MinIO artifact backend.
```

Redis and object storage are post-MVP extensions. Redis is for high-frequency fanout/cache/presence/rate-limit surfaces, not the fact ledger. Object storage is for large artifact payloads, not relational truth.
