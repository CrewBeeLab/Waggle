# API Contract

This document is self-contained for the Waggle Control Plane API implementation. It describes product-facing and admin-facing APIs under `/waggle/v1`, including route inventory, route-registration expectations, canonical paths, and compatibility aliases.

Product callers create or reference Projects, then create runs against those Projects. Product tools are never called directly by runtime adapters; Tool Proxy calls the Product Tool Provider only after ProductIntegration, RunPermissionBoundary, Permission Guard, confirmation, and audit checks.

The current MVP keeps first-class `Project`, internal `Workspace`, `RunWorkspaceView`, Project-scoped governed Artifacts, `ProductIntegration`, `AgentSession`, `AgentPackage`, `RunnerWorkerPool`, `SandboxProfile`, Protocol artifacts, and Explain route seams. AgentPackage registry routes are canonical under `/waggle/v1/packages`. External products create Projects with a display name and optional workspace source/path; Waggle generates `projectId`, and callers use that `projectId` for Project-first runs. Project-first runs are canonical through `/waggle/v1/projects/:projectId/runs`; `/waggle/v1/runs` is also implemented for requests carrying `projectId`. Session-bound run creation remains an internal lower-level compatibility route, not the public SDK run contract. RunPermissionBoundary APIs expose `/run-permission-boundary` and an aggregate `/permissions` view. Product-owned confirmation results use canonical `/runs/:runId/confirm`; `/confirmations` remains a legacy compatibility alias only. Artifact Center uses `/projects/:projectId/artifacts` for a bounded provenance index and `/projects/:projectId/artifacts/:artifactId/content` for hash-verified bounded preview/download chunks; it never exposes RunWorkspaceView paths as download URLs.

Public run responses are projected product views: they do not expose internal `workspaceId`, `defaultWorkspaceId`, or `workspaceViewId`. Internal workspace identifiers are available only through `/waggle/internal/v1/*` debug/admin routes. This keeps Product-facing APIs Project-first while preserving Workspace as Waggle execution state.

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

GET    /waggle/v1/model-catalog
GET    /waggle/v1/model-connections
POST   /waggle/v1/model-connections
GET    /waggle/v1/model-connections/:connectionId
PATCH  /waggle/v1/model-connections/:connectionId

POST   /waggle/v1/packages
GET    /waggle/v1/packages
GET    /waggle/v1/packages/:packageId
POST   /waggle/v1/packages/:packageId/versions
POST   /waggle/v1/packages/:packageId/versions/:version/validate
POST   /waggle/v1/packages/:packageId/versions/:version/eval
POST   /waggle/v1/packages/:packageId/versions/:version/release
POST   /waggle/v1/packages/:packageId/versions/:version/rollback
POST   /waggle/v1/packages/:packageId/versions/:version/deprecate

POST   /waggle/v1/projects
GET    /waggle/v1/projects/:projectId
POST   /waggle/v1/projects/:projectId/runs
GET    /waggle/v1/projects/:projectId/sessions
POST   /waggle/v1/projects/:projectId/sessions
GET    /waggle/v1/projects/:projectId/sessions/:sessionId
POST   /waggle/v1/projects/:projectId/sessions/:sessionId/archive
POST   /waggle/v1/runs
GET    /waggle/internal/v1/projects/:projectId/workspaces
GET    /waggle/internal/v1/workspaces/:workspaceId
GET    /waggle/internal/v1/runs/:runId/workspace-view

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

## Model Catalog and Connection contract

`GET /waggle/v1/model-catalog` returns the versioned provider/model metadata bundled with the running Waggle runtime. Catalog data contains no account or credential state. `GET /waggle/v1/model-connections` returns reusable Connection records, and `POST /waggle/v1/model-connections` creates or replaces a record. Posting the same explicit `id` is the current full-update operation; `PATCH` changes only `status` between `active` and `disabled`. Delete is not implemented.

Persistent Connection credentials are references only: `env_ref`, external `secret_ref`, or an explicitly allowed credentialless `none`. Raw keys remain available only on the run-scoped `modelRequest.credential.inline_api_key` compatibility path with `persist=false`. A Connection-backed Run sends `connectionId` and optional `modelId`; combining `connectionId` with provider, adapter, endpoint, or credential fields is rejected with `409 run_model_policy_denied`.

Connection-management validation failures return HTTP `400` with a stable `error` field such as `invalid_model_connection_request`, `model_catalog_provider_not_found`, `model_connection_requires_models`, `model_connection_default_model_not_found`, `model_connection_requires_base_url`, `unsafe_model_base_url`, or `model_connection_requires_credential_ref`. Missing Connections return `404 model_connection_not_found`. Frontend behavior, error recovery, and current authorization limitations are specified in [Model Catalog and Connection Requirements](./model-catalog-connections-requirements.md).

## Project Session list projection

`GET /waggle/v1/projects/:projectId/sessions` is the authoritative list endpoint for project workbenches. Each `PublicProjectSessionView` includes `latestRunSummary`, derived in one batch from canonical Run and confirmation trace records. It is never reconstructed from `metadata.sessionSummary`; that legacy internal metadata member is removed from the public projection.

The public status vocabulary is `idle`, `running`, `waiting_for_approval`, `succeeded`, `failed`, `cancelled`, and `expired`. `idle` means that the Session has no Run and therefore has no `runId`. All non-terminal internal scheduling/execution statuses map to `running`; `waiting_for_confirmation` maps to `waiting_for_approval`. The summary also includes `updatedAt` and `pendingConfirmationCount`. Terminal summaries always report zero pending confirmations.

Clients should render Session list status, activity, latest Run navigation, and approval badges directly from this response. They may still call `/sessions/:sessionId/runs` for a selected Session's detailed history, but must not fan that request out once per visible row. `latestRunSummary` remains optional in the schema for rolling compatibility with older Control Planes.

## Public event and Evidence projection

`/runs/:runId/events` and typed/legacy SSE are product-facing timeline projections. `/runs/:runId/governed-evidence` is the typed, bounded ordinary-user Evidence projection. `/trace`, `/audit`, `/tool-calls`, and `/evidence` remain Developer Mode projections and must not be used to synthesize ordinary Evidence UI. No projection may return runtime persistence records or provider-native payloads.

Runtime PI text and thinking updates project to:

```json
{
  "messageId": "message_run_123_14",
  "messagePartId": "message_run_123_14_text_1",
  "kind": "text",
  "delta": "incremental text only",
  "renderHint": "markdown"
}
```

`message.completed` uses the same correlation and may contain one bounded `finalText`. PI `toolcall_delta` is never a public `message.delta`; canonical tool lifecycle events carry only `ToolCallPublicView` / `ToolPreview`. Public tool-call list/detail responses omit persisted `input` and `output`. Command bodies, patch text, environment values, raw file/tool output, runtime `message` / `partial`, and provider response objects are forbidden on these routes.

Public `sequence` is an immutable cursor inherited from the trace log. Internal or redacted events can create numeric gaps; clients resume with the last observed sequence and must not wait for every integer. SDK 0.8.9 enables sparse cursor handling in its timeline controller.

Raw records remain internal storage concerns. The existing raw tool-output Developer route is disabled unless `WAGGLE_DEVELOPER_API_TOKEN` is configured and requires the same value through `Authorization: Bearer ...` or `X-Waggle-Developer-Token`. Adding any other Developer raw-data route requires the same explicit authentication guard and a deployment redaction policy; a `/dev` path by itself is not an authorization boundary.
