# Waggle MVP Production Plan

This plan moves Waggle from the v0.7 positioning-aligned and MVP PRD v1.0-aligned Agent Harness contract skeleton to a production-usable MVP. The MVP should prove one safe end-to-end `product_api` vertical slice before expanding into OpenCode-like, OpenClaw-like, coding workspace, or high-risk sandbox scenarios. `docs/mvp-prd.md` is the canonical product requirements source for route names, lifecycle states, P0 capabilities, non-goals, and acceptance criteria.

## MVP target

Waggle MVP must support this minimum production loop:

```text
Product Backend
  -> ProductIntegration + AgentPackage registration
  -> AgentSession creation
  -> AgentRun creation
  -> RunPermissionBoundary compilation
  -> runner-product-api execution
  -> RuntimeToolExecutor
  -> Tool Proxy
  -> Product Tool Provider
  -> trace/audit/callback/result
```

MVP intentionally does not include:

- real OpenCodeAdapter / OpenClawAdapter integration;
- shell, host filesystem, arbitrary network, or native harness defaults;
- full Developer Console UI;
- advanced multi-tenant billing or quotas;
- agent self-evolution beyond proposal/release contracts;
- generalized sandbox orchestration beyond the policy seams needed for safe product_api execution.

## Phase 0: restore engineering greenline

Goal: make the repository repeatably buildable and testable before adding runtime behavior.

Tasks:

1. Restore local and CI TypeScript compiler availability.
2. Ensure the following commands pass in CI and locally:
   - `npm run diagnostics`
   - `npm test`
   - `npm run typecheck`
   - `npm run build`
   - `npm run check`
3. Add GitHub Actions for install, diagnostics, tests, typecheck, and build.
4. Clean ignored/stale `dist` artifacts after the v0.7 build manifest is generated.
5. Add or update `.env.example` with required production configuration names.

Acceptance:

- `main` has a green CI baseline.
- `tsc` is available without manual machine-specific setup.
- Contract artifacts are reproducible from source.

## Phase 1: persistence and registries

Goal: move from JSON-only contract fixtures to durable product-agnostic registry storage.

Initial production storage should be Postgres. Redis may be added later for queues, locks, or hot session state.

Core tables:

- `product_integrations`
- `agent_packages`
- `agent_package_versions`
- `agent_sessions`
- `agent_runs`
- `run_permission_boundaries`
- `tool_definitions`
- `tool_calls`
- `permission_decisions`
- `trace_events`
- `audit_records`

Tasks:

1. Choose and wire a migration/repository approach.
2. Implement repository interfaces in core for ProductIntegration, Package Registry, Tool Registry, Session Registry, Run Registry, RunPermissionBoundary, Trace, and Audit.
3. Seed sample configs into the database.
4. Keep product business objects out of Waggle persistence; store refs, summaries, and metadata only.
5. Add repository tests against a disposable database or deterministic test adapter.

Acceptance:

- Sample configs can be seeded.
- ProductIntegration, AgentPackage, ToolDefinition, AgentSession, and AgentRun can be created/read through repositories.
- Product data boundary is represented in tests.

## Phase 2: Control Plane API minimum handlers

Goal: product backends can create sessions/runs and query run state through real HTTP handlers.

Implement first:

```http
POST   /waggle/v1/product-integrations
GET    /waggle/v1/product-integrations/:productId
POST   /waggle/v1/product-integrations/:productId/verify

POST   /waggle/v1/packages
GET    /waggle/v1/packages/:packageId
POST   /waggle/v1/packages/:packageId/versions/:version/validate
POST   /waggle/v1/packages/:packageId/versions/:version/release

POST   /waggle/v1/sessions
GET    /waggle/v1/sessions/:sessionId
POST   /waggle/v1/sessions/:sessionId/runs
GET    /waggle/v1/runs/:runId
GET    /waggle/v1/runs/:runId/events
GET    /waggle/v1/runs/:runId/trace
GET    /waggle/v1/runs/:runId/audit
GET    /waggle/v1/runs/:runId/permissions
GET    /waggle/v1/runs/:runId/run-permission-boundary
POST   /waggle/v1/runs/:runId/confirmations
```

Tasks:

1. Implement Fastify route handlers behind the existing route contract seams.
2. Validate external inputs with Zod/JSON Schema.
3. Define stable error response shapes.
4. Parse uploaded unified AgentPackage author files into `AgentPackageAuthorSourceBundle`, compile agent/team/flow packages to `AgentPackageManifest`, then run registry validation.
5. Add idempotency support for session/run creation.
6. Add initial product-backend authentication: internal API key or HMAC first, mTLS later.
7. Generate or maintain OpenAPI docs for implemented routes.

Acceptance:

- A product backend can create an AgentSession and AgentRun.
- Run metadata and trace endpoints return stable responses.
- Invalid input and unauthorized access fail closed.

Current executable slice:

- `POST /waggle/v1/sessions` creates a durable AgentSession in the configured repository adapter.
- `POST /waggle/v1/sessions/:sessionId/runs` creates a durable AgentRun, compiles and stores a `RunPermissionBoundary`, and writes minimal run-creation trace/audit evidence.
- `GET /waggle/v1/runs/:runId`, `/events`, `/trace`, `/audit`, `/permissions`, `/tool-calls`, `/permission-decisions`, and `/run-permission-boundary` return stable repository-backed responses for that slice.
- The slice intentionally stops before worker scheduling, Tool Proxy execution, product callback delivery, and terminal run status transitions.

## Phase 3: Permission Compiler and Tool Proxy

Goal: all tool calls are governed by Waggle and no runner/model holds product service credentials.

Permission compiler input:

```text
Waggle global safety policy
∩ ProductIntegration policy
∩ AgentPackage permissions
∩ ToolRegistry risk/effect metadata
∩ user/workspace/session context
∩ ExecutionEnvironment capability
∩ SandboxProfile
∩ RunRequest context
∩ confirmation policy
```

Tasks:

1. Implement `RunPermissionBoundaryCompiler` to create `RunPermissionBoundary` during run creation.
2. Persist `RunPermissionBoundary` and expose it through `/runs/:runId/run-permission-boundary`.
3. Implement Tool Proxy internal execution path.
4. Tool Proxy must validate:
   - tool exists;
   - input schema matches;
   - tool is allowed/ask/deny in RunPermissionBoundary;
   - protected tool families are denied;
   - direct business writes are denied unless product confirmation flow owns the final write;
   - idempotency and rate limit contracts are respected.
5. Inject ProductIntegration credentials only inside Tool Proxy or its secret boundary.
6. Persist `tool_calls`, `permission_decisions`, `trace_events`, and `audit_records`.

Acceptance:

- Undeclared or protected tools are denied before execution.
- Product tools can only be called through Tool Proxy.
- Runner/model/runtime adapter never sees product service credentials.
- Every tool decision has trace and audit evidence.

## Phase 4: runner-product-api vertical slice

Goal: execute a real AgentRun in the safest product_api profile.

Implement in two steps.

### Phase 4A: MockRuntime vertical slice

Use a deterministic mock runtime first. It should:

- consume a created or worker_scheduled AgentRun;
- read packed context and allowed tools;
- optionally request one sample tool call;
- write events, trace, audit, final result, and callback;
- move run status through a terminal state.

### Phase 4B: PiCoreAdapter vertical slice

After the MockRuntime loop is stable, connect `PiCoreAdapter` for production runtime mechanics.

Rules:

- Waggle owns messages, context packing, tools, permissions, trace, retry, and environment.
- PI owns runtime mechanics only.
- All tool calls return to `RuntimeToolExecutor` and Tool Proxy.

Tasks:

1. Implement a long-running `runner-product-api` worker process.
2. Implement run claim, heartbeat, timeout, cancel, and retry handling.
3. Implement `RuntimeToolExecutor` and `RuntimeEventSink` backed by the Control Plane/Core services.
4. Implement product callback/webhook dispatch with idempotency.
5. Ensure worker crash recovery does not leave runs permanently stuck.

Acceptance:

- Creating a run leads to worker execution.
- Run states reach `succeeded`, `failed`, `cancelled`, or `expired`.
- Product callback receives terminal result or failure.
- Trace/audit can be queried after execution.

## Phase 5: minimum production safety and operations

Goal: deploy safely into a private environment.

Tasks:

1. Secret management for:
   - ProductIntegration credentials;
   - model provider credentials;
   - callback signing secrets;
   - internal API credentials.
2. Model Gateway MVP:
   - one provider;
   - no raw provider keys in prompt/runner/tool payloads;
   - usage logging.
3. Observability:
   - structured logs;
   - `runId` / `sessionId` correlation;
   - OpenTelemetry traces;
   - metrics for run count, failure count, denied tools, latency, and callback failures.
4. Deployment:
   - Docker images;
   - Helm values for Control Plane, runner-product-api, Postgres, and secrets;
   - readiness/liveness probes.
5. Backup and rollback:
   - DB migration rollback policy;
   - seed strategy;
   - release rollback flow for AgentPackage versions.

Acceptance:

- Helm/K3s deployment can start from empty infrastructure.
- Restarting services does not lose session/run/trace state.
- Secrets do not appear in logs, traces, callbacks, or model context.

## Phase 6: MVP acceptance scenarios

### Scenario 1: governed product_api agent

```text
Register sample ProductIntegration.
Register and release sample AgentPackage.
Create AgentSession.
Create AgentRun.
runner-product-api executes.
Tool Proxy calls sample.read / sample.propose.
Product callback receives result.
Trace and audit are queryable.
```

### Scenario 2: permission denial

```text
Agent attempts shell.exec, fs.read, arbitrary network, or unknown tool.
Permission Guard denies.
Run does not crash.
Trace records denial reason.
```

### Scenario 3: high-risk confirmation

```text
Tool riskLevel is high and confirmationRequired is true.
Run enters `waiting_for_confirmation` and emits `run.waiting_product_confirmation` for product callbacks.
Product Backend owns confirmation.
Confirmed run continues; unconfirmed run expires or cancels.
```

## Recommended execution order

1. Restore `tsc` and CI greenline.
2. Implement Postgres schema and repositories.
3. Implement Control Plane handlers for ProductIntegration, Package, Session, and Run.
4. Implement PermissionCompiler and Tool Proxy.
5. Implement MockRuntime product_api vertical slice.
6. Connect PiCoreAdapter after the mock loop is stable.
7. Add callback, trace, audit, and operational hardening.
8. Validate Helm deployment and MVP scenarios.

## Production readiness gate

Waggle should not be called MVP-production-usable until all of the following are true:

- `npm run check` passes in CI.
- ProductIntegration, AgentPackage, AgentSession, AgentRun, RunPermissionBoundary, ToolCall, PermissionDecision, TraceEvent, and AuditRecord are persisted.
- Run creation and terminal result flow works through a real Control Plane API.
- Tool Proxy is the only tool execution path.
- Product service credentials are never visible to the model, runner prompt, or runtime adapter.
- At least one product_api RunnerWorker can execute runs continuously with heartbeat and crash recovery.
- Sample product acceptance scenarios pass end to end.
- Logs/traces/metrics expose enough evidence to debug run failures without leaking secrets.
