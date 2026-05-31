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

## Current production gap baseline

This section is the current implementation-to-MVP gap backlog. It is intentionally written as a production readiness baseline before feature convergence work starts. The current repository is a contract skeleton plus a minimal executable Control Plane slice; the following items are not yet production-complete.

### ProductIntegration Registry

Current gap: ProductIntegration API surfaces now have an executable S2 P0 registry slice for register, list, read, update, deterministic verify, disable, status/version history records, and disabled-integration run blocking. Remaining production depth is real Product Tool Provider connectivity verification, credential-manager integration, and dedicated version/audit tables beyond the current registry record history.

Required closure:

- Implement real ProductIntegration registration, read, update, verify, disable, status, and version records.
- Verify tool provider connectivity before a ProductIntegration can be marked production-ready.
- Validate ProductIntegration auth configuration, including HMAC first and mTLS / service token as supported deployment options.
- Validate callback configuration and callback auth.
- Enforce disabled ProductIntegration behavior for new AgentRuns.

### AgentPackage Registry and Release

Current gap: AgentPackage Registry and release flow are not yet production state machines.

Required closure:

- Implement CAP v0.2 source ingestion for `package.yaml`, `agent.md`, `team.yaml`, `agents/*.md`, `policy.yaml`, `context.yaml`, and `evals.yaml`.
- Add upload / parsing / compile path into Waggle AgentPackage bundle records.
- Implement validate, eval, release, rollback, deprecate, disable, and release-channel state transitions.
- Persist packageHash, promptHash, policyHash, toolSchemaHash, validation results, eval results, and release records.
- Ensure rollback affects only new runs and never rewrites historical run package refs.

### Production persistence

Current gap: SQLite is local JSON repository scaffolding; Postgres is not yet a production repository implementation.

Required closure:

- Implement production Postgres tables, indexes, migrations, and repository semantics for all P0 records.
- Add idempotency keys, outbox events, callback deliveries, run queue, worker leases, worker heartbeats, retention records, and migration history.
- Define backup / restore and migration rollback policy.
- Keep Product Backend business objects out of Waggle storage; store refs, summaries, hashes, and redacted evidence only.
- Preserve SQLite as local/developer storage, not the server production baseline.

### AgentRun lifecycle

Current gap: the executable slice now advances run creation through `context_packed` and `worker_scheduled`, records run queue metadata, supports create-run idempotency, terminal cancel/fail/expire transitions, and exposes session-world/compact/close/read APIs. It still stops before a real worker claims the run, starts model/runtime execution, performs Tool Proxy calls, or delivers terminal callbacks.

Required closure:

- Implement full state progression through `context_packed`, `worker_scheduled`, `running`, `waiting_for_tool`, `waiting_for_confirmation`, and terminal statuses.
- Implement cancel, timeout, retry, resume, idempotencyKey, and sanitized failure reasons.
- Ensure every state transition is persisted as run metadata and trace evidence.
- Ensure run timeout stops model stream and further tool calls.

### RunPermissionBoundary compiler

Current gap: boundary compilation is mainly derived from package allowed tools and does not yet compute the full policy intersection.

Required closure:

- Compile the intersection of global safety policy, ProductIntegration policy, AgentPackage permissions, ToolDefinition risk/effect metadata, user/workspace permission, SessionWorld, ExecutionEnvironment, SandboxProfile, RunRequest context, and confirmation policy.
- Persist decision matrix, explain metadata, policyHash, toolSchemaHash, packageHash, and expiry information.
- Implement expire / revoke semantics and optional signed / portable verification metadata.
- Ensure Runtime Adapter and AgentPackage code cannot mutate a compiled boundary.

### Tool Proxy execution path

Current gap: RuntimeToolExecutor now has a deterministic Tool Proxy evidence path for allow/ask/deny, input/output schema checks, tool-call idempotency, redaction, persisted `tool_calls`, `permission_decisions`, trace, and audit records, plus a mock Product Tool Provider client for local execution. Remaining production gaps are a concrete network Product Tool Provider client, credential-manager injection, rate-limit/quota enforcement, timeout/retry depth, and wiring into a real RunnerWorker/runtime loop.

Required closure:

- Implement `ToolProxy.callTool` as the only tool execution path.
- Add runtime input and output schema validation. [P0 deterministic path implemented]
- Implement Product Tool Provider HTTP client, timeout, retry, structured ToolResult, and sanitized errors.
- Inject product credentials only inside the Tool Proxy / credential boundary.
- Enforce idempotency, rate limits, quotas, confirmation gate, and result redaction. [idempotency, confirmation ask, and redaction implemented; rate/quotas remain]
- Persist tool calls, permission decisions, trace events, and audit records. [P0 deterministic path implemented]
- Fail closed when tool schema, boundary, policy, trace, or audit cannot be verified or persisted.

### RunnerWorker and Scheduler

Current gap: runner-product-api, worker pools, scheduler, leases, heartbeats, draining, and session affinity are still skeleton/config surfaces.

Required closure:

- Implement a long-running `runner-product-api` worker for product_api runs without spawning a new process per run.
- Implement scheduling, run claim, heartbeat, worker lease, max concurrency, draining, graceful shutdown, session affinity, and environment affinity.
- Implement abort propagation, timeout enforcement, retry/fail policy, and crash recovery.
- Add Scheduler Explain evidence for worker selection.

### PiCoreAdapter runtime execution

Current gap: PI packages are imported and adapter contracts exist, but `PiCoreAdapter` still records `executesPiCore: false` and `implementationStatus: "contract_skeleton"`.

Required closure:

- Execute `agentLoopContinue` through the production PiCoreAdapter path.
- Bridge PI messages, events, tool calls, model gateway calls, abort, and resume into Waggle-owned lifecycle services.
- Ensure all PI tool calls go through RuntimeToolExecutor and Tool Proxy.
- Keep PI built-in tools disabled in production.

### Trace, Audit, and Replay

Current gap: trace/audit persistence currently covers only minimal run creation evidence.

Required closure:

- Persist message stream metadata, tool calls, permission decisions, confirmation events, artifacts, business effects, worker metadata, runtime metadata, and final results.
- Enforce per-run monotonic sequence.
- Add redaction policy enforcement for trace/audit payloads.
- Implement replay/debug metadata, trace viewer support, diagnostic export, and audit retention behavior.

### Events, Callback, and Confirmation

Current gap: product event delivery and confirmation are not yet an end-to-end flow.

Required closure:

- Implement SSE, webhook, and polling fallback as supported event transports.
- Add callback retry, idempotency, signing/auth, and delivery audit.
- Implement BusinessEffectProposal -> product confirmation -> confirmation result -> run resume / finish flow.
- Ensure Product Backend owns final business writes and user confirmation.

### Security and secret management

Current gap: security is largely expressed as contracts, configuration intent, and tests, not full production enforcement.

Required closure:

- Implement Product Backend auth with HMAC first and deployment support for mTLS / service token.
- Add Secret Store / ProductIntegration credential manager and Model Gateway credential isolation.
- Ensure model provider keys, product credentials, signing keys, and raw auth tokens never enter prompts, runner payloads, logs, trace, or sandbox.
- Enforce network policies for product_api and sandbox_job profiles.
- Add security tests for direct DB access, Tool Proxy bypass, secret redaction, sandbox network denial, and fail-closed behavior.

### Developer Console

Current gap: Dev Console currently exposes area lists and explain route skeletons, not a usable production console.

Required closure:

- Implement viewers for runs, traces, audit records, Tool Calls, RunPermissionBoundaries, packages, tools, workers, runtime adapters, sandbox profiles, and memory summaries.
- Implement permission, boundary, sandbox, scheduler, session-world, and tool-call explain views.
- Add redaction-by-default and no-raw-credentials guarantees.
- Add diagnostic export UI / API.

### Observability, operations, and deployment

Current gap: production operations are not complete.

Required closure:

- Add structured logs, correlation propagation, metrics, alerts, and health checks.
- Implement Docker / Helm / K3s deployment hardening for Control Plane, runner-product-api, Postgres, secrets, and network policy.
- Add backup, retention, incident, rollback, and migration runbooks.
- Add load tests and security tests against MVP capacity and safety targets.

### PlanBee production integration

Current gap: repository examples remain product-agnostic; PlanBee is not implemented as a real integration.

Required closure:

- Add PlanBee ProductIntegration and planbee tool namespace definitions.
- Add PlanBee AgentPackages such as `planbee.todo-manager`, `planbee.decision-council`, and `planbee.docs-assistant` according to PRD scope.
- Implement PlanBee Product Tool Provider and ActionPlan / BusinessEffectProposal flow.
- Validate product-owned confirmation and final write flow from PlanBee UI / Backend.

## Module-sliced implementation plan

Feature convergence must be implemented as cohesive module slices rather than one broad PRD sweep. Each slice should be small enough to keep the active codebase context, implementation diff, tests, and review evidence inside one ChatGPT-5.5 400k-context working session.

### Iteration sizing rules for a 400k context window

- Keep one iteration focused on one primary framework module or one vertical seam between two adjacent modules.
- Target active read context below roughly 180k-240k tokens, leaving the remaining context for reasoning, implementation, test output, review, and recovery.
- Prefer 10-30 modified source/test files per implementation slice; split the slice when a change needs more than about 40 files or crosses more than two top-level packages.
- Prefer a diff size that can be reviewed in one sitting: roughly 1k-6k changed lines for normal slices, up to 8k only for schema/test-heavy storage work.
- Keep each slice independently shippable behind existing contracts: diagnostics, tests, typecheck, build, and any slice-specific integration tests must pass before moving on.
- Do not combine independent risks. For example, do not implement Postgres migrations, Tool Proxy execution, and PiCore runtime execution in the same iteration.
- For production-critical paths, implement deterministic mock or local adapter behavior before external runtime / network behavior.

### Priority semantics

The S0-S13 slices describe implementation order and module cohesion, not equal product priority. Each slice can contain a P0 minimum and P1/P2 follow-up work.

| Priority | Meaning | Completion rule |
| --- | --- | --- |
| P0 minimum | Blocks MVP production usability or blocks the first safe product_api vertical slice. | Must be implemented, tested, documented, and verified before MVP production sign-off. |
| P1 follow-up | Production hardening or operator/developer efficiency that can land shortly after the first production pilot if P0 safety is not weakened. | Must be tracked, but can be deferred when the P0 path remains safe, observable, and recoverable. |
| P2 reserved | Long-term scale, marketplace, advanced UX, or multi-runtime expansion beyond the MVP pilot. | Keep contracts extensible, but do not implement during MVP convergence unless explicitly promoted. |

When a slice includes mixed priorities, the implementation task must explicitly state the P0 subset being closed. Do not use P1/P2 work to justify delaying a P0 production invariant.

### Cohesive implementation slices

| Slice | Priority semantics | Cohesive module boundary | Primary areas | Scope | Exit evidence |
| --- | --- | --- | --- | --- | --- |
| S0 | P0 minimum | Engineering greenline and route composition | `apps/control-plane`, `scripts`, tests | Keep existing behavior green, clean obvious structure issues, and ensure route composition is readable before feature work. | `npm run check`; Control Plane HTTP tests pass. |
| S1A | P0 minimum | Storage schema and migration foundation | `packages/core/src/storage`, `packages/protocol/src/storage`, `test/mvpStorage.test.mjs` | Define concrete Postgres P0 table DDL, indexes, migration runner shape, and repository contract expectations without implementing all business flows. | Migration tests; schema/index assertions; no product business object storage. |
| S1B | P0 minimum | Production repository adapter | `packages/core/src/storage/adapters/postgres`, repository tests | Implement Postgres connection, migrations, CRUD/list semantics, transaction behavior, and parity tests against in-memory/SQLite where applicable. | Disposable Postgres or test adapter suite; storage health; fail-closed config tests. |
| S1C | P0 minimum, P1 retention/backup depth | Durable coordination records | `packages/core/src/storage`, `packages/core/src/workers`, `packages/core/src/runtime` | Add idempotency keys, outbox/callback deliveries, run queue, worker leases, worker heartbeats, and minimum retention metadata as P0; deeper retention automation and backup workflows are P1. | Queue/lease/idempotency tests; migration rollback notes. |
| S2 | P0 minimum | ProductIntegration Registry | `packages/protocol/src/product-integration*`, `packages/core/src/product-integration`, `apps/control-plane/src/http`, config/tests | Implement register/read/update/verify/disable/status/version records; validate auth, callback, data boundary, and tool provider connectivity via deterministic mock client. | ProductIntegration API tests; disabled integration blocks new runs; verification evidence persisted. |
| S3A | P0 minimum | Tool Registry | `packages/core/src/registry`, `packages/protocol/src/tool*`, `apps/control-plane/src/http`, config/tests | Implement usable Tool Registry read, validation, and permission explain APIs backed by persisted ToolDefinition records. | Tool API tests; bad tool validation failures; permission explain uses stored RunPermissionBoundary and ToolDefinition. |
| S3B | P0 minimum, P1 advanced release UX | AgentPackage Registry / Release | `packages/core/src/registry`, `packages/protocol/src/agent-package*`, `apps/control-plane/src/http`, examples/tests | Executable JSON/parsed-source register, version, validate, deterministic eval placeholder, release, rollback, deprecate, and release hashes are implemented as the P0 control-plane registry boundary; raw CAP multipart upload/YAML parsing, package diff, approval workflow, canary, and signing are P1/future. | Package API tests; bad package validation failures; rollback preserves historical run refs. |
| S4 | P0 minimum | AgentSession and AgentRun lifecycle | `packages/core/src/sessions`, `packages/core/src/runtime`, `apps/control-plane/src/http` | Extend run creation beyond `permission_boundary_compiled` into context packing and scheduling-ready states; add idempotencyKey, cancel, timeout metadata, sanitized errors, and terminal state writes without real worker execution yet. | Run lifecycle API tests; idempotent create tests; cancel/timeout state tests; trace sequence assertions. |
| S5 | P0 minimum, P1 signed portable boundary | RunPermissionBoundary compiler / explain | `packages/core/src/permissions`, `packages/core/src/sessions`, `packages/core/src/sandbox`, `packages/core/src/registry` | Replace package-only boundary compilation with policy intersection from global policy, ProductIntegration, package, tools, user/workspace/session, environment, sandbox, request context, and confirmation rules as P0; signed/portable remote verification may be P1 if central validation is sufficient for pilot deployment. | Boundary matrix tests; allow/ask/deny explain tests; expired/revoked boundary denial tests. |
| S6 | P0 minimum | Tool Proxy execution path | `packages/core/src/tools`, `packages/core/src/permissions`, `packages/core/src/trace`, `packages/core/src/product-integration` | Deterministic RuntimeToolExecutor/Tool Proxy path now covers schema validation, Permission Guard, confirmation ask, tool-call idempotency, mock Product Tool Provider client, redaction, and trace/audit writes; remaining production depth is network Product Tool Provider client, credential injection, rate/quotas, and runner/runtime wiring. | allow/ask/deny/idempotency/schema tests; trace/audit persistence evidence; future network client tests. |
| S7 | P0 minimum, P1 transport breadth | Events, callbacks, proposals, and confirmation | `packages/core/src/proposals`, `packages/core/src/trace`, `apps/control-plane/src/http`, callback delivery storage | Implement one production event transport plus polling fallback, callback retry/idempotency, BusinessEffectProposal creation, confirmation result recording, and run resume/finish hooks as P0; supporting every transport equally is P1. | Callback delivery tests; confirmation audit tests; duplicate callback/result dedupe tests. |
| S8 | P0 minimum | RunnerWorker / Scheduler with MockRuntime | `packages/core/src/workers`, `packages/core/src/runtime`, `apps/runner`, worker storage | Implement long-running runner-product-api semantics with run claim, heartbeat, lease, draining, session affinity, abort propagation, timeout enforcement, and deterministic MockRuntime terminal runs. | Create run -> worker executes -> terminal status; crash/lease tests; scheduler explain tests. |
| S9 | P0 minimum | PiCoreAdapter runtime execution | `packages/runtime-pi`, `apps/runner`, `packages/core/src/runtime` | Turn PiCoreAdapter from execution plan into real `agentLoopContinue` execution; bridge PI messages/events/tool calls/model gateway/abort/resume through Waggle-owned boundaries. | PiCore adapter integration tests; built-in tools disabled; all tool calls hit RuntimeToolExecutor. |
| S10 | P0 trace/audit/diagnostic minimum, P1 replay/full console | Trace / Audit / Replay / Dev Console viewers | `packages/core/src/trace`, `apps/dev-console`, `apps/control-plane/src/http` | Persist full P0 run evidence, monotonic sequence, redaction, diagnostic export, and minimal viewer/explain surfaces as P0; deterministic replay and full Dev Console UI are P1. | Failed-run diagnostic scenario; boundary/tool/worker explain tests; export contains no secrets. |
| S11 | P0 minimum, P1 deployment variants | Security, secrets, model gateway, and sandbox enforcement | `packages/core/src/models`, `packages/core/src/sandbox`, `config`, `charts`, security tests | Add credential boundaries, model gateway auth isolation, product backend auth, product_api/sandbox policy enforcement, sandbox denial tests, and secret redaction tests as P0; multiple secret backends and advanced network backends are P1. | Direct DB/service credential/tool bypass tests fail as expected; secret scan/redaction tests pass. |
| S12 | P0 first package, P1 remaining PlanBee packages | PlanBee production vertical slice | product-specific examples/integration package, Product Tool Provider template, package registry fixtures | Add PlanBee ProductIntegration, PlanBee tool namespace, and `planbee.todo-manager` vertical path as P0; `planbee.decision-council` and `planbee.docs-assistant` can be P1 if todo-manager proves the production loop. | PlanBee todo-manager happy path; duplicate detection; confirmation writes owned by Product Backend mock. |
| S13 | P0 deployability/observability minimum, P1 hardening depth | Operations and deployment hardening | `charts`, Docker/deployment files, docs/runbooks, observability tests | Add structured logs, metrics, alerts, readiness/liveness, minimal Helm/K3s deployment, and rollback checklist as P0; deeper load testing, extended runbooks, and enterprise ops hardening are P1. | Local/K3s deployment smoke test; load target evidence; runbook and rollback checklist. |

### Dependency order

Recommended implementation order:

```text
S0
  -> S1A -> S1B -> S1C
  -> S2 -> S3A -> S3B
  -> S4 -> S5 -> S6 -> S7
  -> S8 -> S9
  -> S10 -> S11
  -> S12 -> S13
```

Storage and registry slices come first because all later production behavior must persist durable evidence. MockRuntime and Tool Proxy should be completed before PiCoreAdapter execution so runtime integration does not hide governance defects. PlanBee should wait until the generic product_api loop is stable enough to prove a real product integration rather than becoming a one-off shortcut.

### Per-slice completion gate

Every implementation slice must close with:

- updated or added tests for the behavior introduced in that slice;
- `npm run diagnostics`;
- `npm test`;
- `npm run typecheck`;
- `npm run build`;
- explicit evidence for any production invariant touched by the slice;
- a short note in this plan or companion implementation notes when scope changes or a gap is intentionally deferred.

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
Run enters `waiting_for_confirmation` and emits `run.waiting_for_confirmation` for product callbacks.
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
