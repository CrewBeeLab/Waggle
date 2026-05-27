# API Contract

Waggle exposes product-facing and admin-facing APIs under `/waggle/v1`. Core API groups are sessions, runs, packages, ProductIntegrations, tools, RunPermissionBoundaries, memory, traces, proposals, releases, worker/runtime health, and developer diagnostics. `docs/mvp-prd.md` is the canonical MVP API source.

Product callers create sessions/runs through Run API and receive idempotent callbacks through their Product Callback endpoint. Product tools are never called directly by runtime adapters; Tool Proxy calls the Product Tool Provider only after ProductIntegration, RunPermissionBoundary, Permission Guard, confirmation, and audit checks.

v0.7 keeps first-class `ProductIntegration`, `AgentSession`, `AgentPackage`, `RunnerWorkerPool`, `SandboxProfile`, and Dev Explain route seams. AgentPackage registry routes are canonical under `/waggle/v1/packages`. Unified AgentPackage author sources (`package.yaml`, `agent.md` or `team.yaml`, optional `flow.yaml`, `policy.yaml`, optional `tools.yaml`/`context.yaml`/`skills`/`resources`/`prompts`) are supported at the core compiler boundary after an upload adapter or CLI parses them into the SDK `AgentPackageAuthorSourceBundle`; the compiler accepts `agent`, `team`, and `flow` package kinds and emits an `AgentPackageManifest` for existing registry validation. Runs are created inside sessions through `/waggle/v1/sessions/:sessionId/runs`; direct `/runs` creation is not a stable MVP contract surface. RunPermissionBoundary APIs expose `/run-permission-boundary` and an aggregate `/permissions` view; product-owned confirmation results are represented by `/runs/:runId/confirmations`.

## MVP canonical route inventory

```http
POST   /waggle/v1/product-integrations
GET    /waggle/v1/product-integrations
GET    /waggle/v1/product-integrations/:productId
PATCH  /waggle/v1/product-integrations/:productId
POST   /waggle/v1/product-integrations/:productId/verify
GET    /waggle/v1/product-integrations/:productId/tools
POST   /waggle/v1/product-integrations/:productId/disable

POST   /waggle/v1/packages
GET    /waggle/v1/packages
GET    /waggle/v1/packages/:packageId
POST   /waggle/v1/packages/:packageId/versions
POST   /waggle/v1/packages/:packageId/versions/:version/validate
POST   /waggle/v1/packages/:packageId/versions/:version/eval
POST   /waggle/v1/packages/:packageId/versions/:version/release
POST   /waggle/v1/packages/:packageId/versions/:version/rollback
POST   /waggle/v1/packages/:packageId/versions/:version/deprecate

POST   /waggle/v1/sessions
GET    /waggle/v1/sessions/:sessionId
PATCH  /waggle/v1/sessions/:sessionId
GET    /waggle/v1/sessions/:sessionId/messages
GET    /waggle/v1/sessions/:sessionId/summary
GET    /waggle/v1/sessions/:sessionId/environment
GET    /waggle/v1/sessions/:sessionId/runs
GET    /waggle/v1/sessions/:sessionId/session-world
POST   /waggle/v1/sessions/:sessionId/runs
POST   /waggle/v1/sessions/:sessionId/compact
POST   /waggle/v1/sessions/:sessionId/close

GET    /waggle/v1/runs/:runId
POST   /waggle/v1/runs/:runId/cancel
GET    /waggle/v1/runs/:runId/events
GET    /waggle/v1/runs/:runId/trace
GET    /waggle/v1/runs/:runId/audit
GET    /waggle/v1/runs/:runId/tool-calls
GET    /waggle/v1/runs/:runId/permission-decisions
GET    /waggle/v1/runs/:runId/run-permission-boundary
POST   /waggle/v1/runs/:runId/confirmations

GET    /waggle/v1/tools
GET    /waggle/v1/tools/:toolName
POST   /waggle/v1/tools/validate
POST   /waggle/v1/tools/explain-permission

POST   /waggle/v1/dev/explain/permission
POST   /waggle/v1/dev/explain/sandbox
POST   /waggle/v1/dev/explain/scheduler
POST   /waggle/v1/dev/explain/session-world
POST   /waggle/v1/dev/explain/run-permission-boundary

GET    /waggle/v1/worker-pools
GET    /waggle/v1/worker-pools/:poolId
GET    /waggle/v1/workers
GET    /waggle/v1/workers/:workerId
GET    /waggle/v1/runtime-adapters
GET    /waggle/v1/runtime-adapters/:adapterId/health
```

Storage Profile Architecture adds a system diagnostics route at `/waggle/v1/system/storage`. The route exposes storage profile, driver, capability level, queue mode, worker lease mode, outbox mode, and migration status without exposing database URLs, product credentials, provider API keys, or secret material. Product-facing APIs do not change between SQLite Local Control Plane and PostgreSQL Server Control Plane profiles.
