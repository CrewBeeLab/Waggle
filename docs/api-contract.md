# API Contract

This document is self-contained for the Waggle Control Plane API implementation. It describes product-facing and admin-facing APIs under `/waggle/v1`, including route inventory, route-registration expectations, canonical paths, and compatibility aliases.

Product callers create sessions/runs through Run API and receive idempotent callbacks through their Product Callback endpoint. Product tools are never called directly by runtime adapters; Tool Proxy calls the Product Tool Provider only after ProductIntegration, RunPermissionBoundary, Permission Guard, confirmation, and audit checks.

The current MVP keeps first-class `ProductIntegration`, `AgentSession`, `AgentPackage`, `RunnerWorkerPool`, `SandboxProfile`, Protocol artifacts, and Explain route seams. AgentPackage registry routes are canonical under `/waggle/v1/packages`. Runs are created inside sessions through `/waggle/v1/sessions/:sessionId/runs`; direct `/runs` creation is not a stable MVP contract surface. RunPermissionBoundary APIs expose `/run-permission-boundary` and an aggregate `/permissions` view. Product-owned confirmation results use canonical `/runs/:runId/confirm`; `/confirmations` remains a legacy compatibility alias only.

## MVP canonical route inventory

```http
POST   /waggle/v1/product-integrations
GET    /waggle/v1/product-integrations
GET    /waggle/v1/product-integrations/:productId
PATCH  /waggle/v1/product-integrations/:productId
POST   /waggle/v1/product-integrations/:productId/verify
GET    /waggle/v1/product-integrations/:productId/tools
POST   /waggle/v1/product-integrations/:productId/disable

GET    /waggle/v1/health
GET    /waggle/v1/compatibility
GET    /waggle/v1/protocol
GET    /waggle/v1/openapi.json
GET    /waggle/v1/schemas/:schemaName.json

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
POST   /waggle/v1/runs/:runId/execute
GET    /waggle/v1/runs/:runId/events
GET    /waggle/v1/runs/:runId/trace
GET    /waggle/v1/runs/:runId/audit
GET    /waggle/v1/runs/:runId/tool-calls
GET    /waggle/v1/runs/:runId/permission-decisions
GET    /waggle/v1/runs/:runId/run-permission-boundary
GET    /waggle/v1/runs/:runId/permissions
POST   /waggle/v1/runs/:runId/confirm

GET    /waggle/v1/tools
GET    /waggle/v1/tools/:toolName
POST   /waggle/v1/tools/validate
POST   /waggle/v1/tools/explain-permission

POST   /waggle/v1/explain/permission
POST   /waggle/v1/explain/sandbox
POST   /waggle/v1/explain/scheduler
POST   /waggle/v1/explain/session-world
POST   /waggle/v1/explain/run-permission-boundary
POST   /waggle/v1/explain/tool-call

GET    /waggle/v1/worker-pools
GET    /waggle/v1/worker-pools/:poolId
GET    /waggle/v1/workers
GET    /waggle/v1/workers/:workerId
POST   /waggle/v1/workers/:workerId/execute-next
GET    /waggle/v1/runtime-adapters
GET    /waggle/v1/runtime-adapters/:adapterId/health
```

Storage Profile Architecture adds a system diagnostics route at `/waggle/v1/system/storage`. The route exposes storage profile, driver, capability level, queue mode, worker lease mode, outbox mode, and migration status without exposing database URLs, product credentials, provider API keys, or secret material. Product-facing APIs do not change between SQLite Local Control Plane and PostgreSQL Server Control Plane profiles.
