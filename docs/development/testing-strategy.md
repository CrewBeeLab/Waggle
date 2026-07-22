# Testing and Integration Strategy

This is the canonical Waggle implementation testing guide. Use it to choose the smallest useful verification path and to know when a source-only check is not enough.

Waggle tests focus on product-governance contracts: schema validation, ProductIntegration validation, required RunPermissionBoundary, Permission Guard, Tool Registry, Tool Proxy seams, Package Registry, AgentSession/RunnerWorker/ExecutionEnvironment seams, Context Packager, Memory policy, Sandbox builders, Runtime Adapter contracts, Trace/Audit redaction, and naming lint.

Integration tests use mock products and real Control Plane paths: a mock Product Backend creates a run, a mock Product Tool Provider receives governed calls, disallowed namespaces are denied, business writes stay product-owned, memory remains isolated, callbacks are idempotent, and sandbox egress remains restricted.

## Verification layers

| Layer | Use when | Command / evidence |
| --- | --- | --- |
| TypeScript build | You changed TypeScript and want fast feedback. | `npm run build:ts` |
| Targeted node test | You changed one subsystem or need a regression loop. | `node --test --test-name-pattern "<case>" test/<file>.mjs` after `npm run build:ts` |
| Full source gate | Before saying a Waggle source change is complete. | `npm run check` |
| Contract gate | Public protocol/API/SDK-facing behavior changed. | `npm run test:contract` plus SDK checks and drift checks. |
| Package build | You need a deployable local artifact. | `npm run package:dev` or `npm run package:release` |
| Packaged Docker integration | Desktop, SDK, HTTP/SSE, storage, deployment, or package content changed. | Start `dist/packages/waggle-0.7.0-development` with Docker Compose and verify public endpoints plus a real run. |
| Live model run smoke | Runtime adapter, model gateway, SSE/event loop, tool loop, or Desktop-visible behavior changed. | Create a project/session/run, execute it, inspect `/events` and `/evidence`. |
| Complex tool live acceptance | Tool lifecycle, trace storage, terminal convergence, confirmation resume, SSE recovery, or coding-agent reliability changed. | Run `corepack pnpm tool-live:acceptance`; see [tool-live-acceptance.zh-CN.md](./tool-live-acceptance.zh-CN.md). |
| Deployment resilience acceptance | Attention retention、Events/Attention/Active Task 反复长故障恢复或 accepted Run authority 需要部署态证据。 | 在隔离 development Compose 上运行 `corepack pnpm resilience:acceptance`；见 [resilience-acceptance.zh-CN.md](./resilience-acceptance.zh-CN.md)。 |
| Benchmark smoke | You need repeatable Waggle-loop benchmark evidence. | Root `benchmarks/scripts/waggle-native-smoke.mjs` while Waggle is running. |

`npm run check` expands to diagnostics, tests, typecheck, and build verification. It is the normal completion gate for `waggle/` source changes.

## Source test commands

Run from `waggle/` unless noted otherwise.

```bash
npm run diagnostics
npm run build:ts
npm test
npm run typecheck
npm run build
npm run check
```

Focused commands:

```bash
npm run test:contract
npm run test:e2e:complex-tool
node --test --test-name-pattern "RuntimeToolExecutor executes governed Workspace tools" test/runtimeToolExecutor.test.mjs
node --test --test-name-pattern "Control Plane creates Project-first run with internal workspace view" test/controlPlaneApp.test.mjs
```

Prefer focused commands while developing, but finish with `npm run check` unless the change is documentation-only and the relevant diagnostics are explicitly recorded.

WCP-RESILIENCE-002 不对共享 Control Plane 注入故障。必须从当前源码重建 development package，使用独立 Compose project、独立 PostgreSQL volume 和默认关闭的 deterministic acceptance runtime；正式 1/2/3/5 分钟窗口、快速接线模式、脱敏报告及清理命令见 [部署态 Retention 与长故障安全验收](./resilience-acceptance.zh-CN.md)。

## Test file map

| File | Primary coverage |
| --- | --- |
| `test/framework.test.mjs` | Framework, route, dependency, architecture, and package baseline contracts. |
| `test/mvpStorage.test.mjs` | Storage schema, adapter, repository, and profile contracts. |
| `test/permissionGuard.test.mjs` | Permission boundary and protected tool decisions. |
| `test/runtimeToolExecutor.test.mjs` | Tool Proxy, Product Tool Provider client, provider protocol, workspace tools, idempotency, and schema failures. |
| `test/controlPlaneApp.test.mjs` | Fastify API, project/session/run flows, package registry, provider surfaces, evidence, model credentials, and local execution paths. |
| `test/sessionRunLifecycle.test.mjs` | AgentRun lifecycle, queues, trace monotonicity, callbacks, cancellation, failure, and session world. |
| `test/piRuntimeAdapter.test.mjs` / `test/piCoreAdapterExecution.test.mjs` | PI runtime adapter safety and executable PI core bridge. |
| `test/piLiveBigModelRunloop.test.mjs` / `test/piModelGateway.test.mjs` | Live model gateway and BigModel/ZAI run loop behavior when credentials are available. |
| `test/sdkIntegration.test.mjs` | SDK-style HTTP integration against the Control Plane API. |
| `test/runnerControlPlanePoller.test.mjs` | Runner worker polling and execute-next integration. |
| `test/agentPackageAuthorSource.test.mjs` | AgentPackage author-source compilation and validation. |
| `test/buildManifest.test.mjs` | Build manifest and source hash verification. |

## Integration test paths

### Control Plane API integration

Use when API routes, project/session/run behavior, evidence, provider surfaces, model credentials, or SDK-facing responses changed.

Minimum source-side path:

```bash
npm run build:ts
node --test test/controlPlaneApp.test.mjs
```

Focused examples:

```bash
node --test --test-name-pattern "Control Plane creates and reads AgentSession and AgentRun records" test/controlPlaneApp.test.mjs
node --test --test-name-pattern "Control Plane creates Project-first run with internal workspace view" test/controlPlaneApp.test.mjs
node --test --test-name-pattern "Control Plane executes a queued AgentRun through the local runtime closure" test/controlPlaneApp.test.mjs
```

Acceptance evidence:

- route status codes match the public contract;
- public responses do not expose internal workspace handles unless the endpoint is explicitly dev/evidence scoped;
- run evidence includes RunPermissionBoundary, trace, audit, tool calls, permission decisions, workspace operations, and redacted model credentials where relevant.

### Model Catalog and Connection integration

Use when changing Catalog generation, provider adapters, Connection persistence/validation, model request parsing, RunModelSurface resolution, SDK model APIs, or Desktop model selection.

Minimum source-side path:

```bash
npm run build:ts
node --test --test-name-pattern "Control Plane exposes the runtime model catalog" test/controlPlaneApp.test.mjs
node --test test/piModelGateway.test.mjs
npm run verify:sdk-drift
```

Cross-repository path:

```bash
cd ../waggle-sdk && npm run check
cd ../waggle-desktop && npm run ci
```

Acceptance evidence must prove Catalog version/source, Catalog/provider model validation, Connection persistence without raw keys, active/scope/model policy enforcement, no mixed Connection/inline authority, native/custom adapter selection, Desktop server-Connection request mapping, and preserved Control Plane default/device-provider compatibility. For a packaged live check, rebuild Waggle, register an env-ref Connection, create and execute a real Run through it, then inspect RunModelSurface and evidence for `connectionId`/Catalog provenance and credential redaction.

### Tool Proxy and workspace tool integration

Use when changing `RuntimeToolExecutor`, Tool Registry schema, Product Provider protocol, workspace tools, permission decisions, or tool output validation.

Minimum path:

```bash
npm run build:ts
node --test test/runtimeToolExecutor.test.mjs
```

Focused examples:

```bash
node --test --test-name-pattern "RuntimeToolExecutor executes governed Workspace tools through Workspace Guard" test/runtimeToolExecutor.test.mjs
node --test --test-name-pattern "RuntimeToolExecutor invokes RunProviderSurface tools through HTTP Provider Protocol" test/runtimeToolExecutor.test.mjs
```

Acceptance evidence:

- allowed tools create `permission.decision.recorded` and `tool.call.completed` evidence;
- denied tools create denied tool-call evidence and do not call providers;
- schema-invalid provider output fails closed with `tool_output_schema_invalid`;
- workspace artifact/patch/diff/revert operations persist workspace operation evidence.
- Artifact Center tests cover stable pagination, provenance metadata, safe-text-only preview, download chunks, actor narrowing, hash drift, missing content, and Project archive fail-closed behavior.

### Runner / execution loop integration

Use when changing run queue, leases, RunnerWorker polling, local execution service, SSE projection, or runtime adapter behavior.

Minimum path:

```bash
npm run build:ts
node --test test/sessionRunLifecycle.test.mjs test/runnerControlPlanePoller.test.mjs test/piRuntimeAdapter.test.mjs
```

Acceptance evidence:

- queued runs transition to terminal state;
- worker lease and heartbeat records are consistent;
- adapters that ignore abort, stalled model streams, provider resets, denied-tool silence, and lost worker leases converge to a persisted terminal state;
- Run detail, Session summary, terminal event replay, audit, and evidence agree while partial pre-failure events remain readable;
- trace sequences are monotonic;
- product-visible events include run lifecycle and message/tool/permission events.

### SDK-facing integration

Use when public API shape, OpenAPI/JSON Schema, generated protocol metadata, SDK route compatibility, or product-visible event names changed.

From `waggle/`:

```bash
npm run test:contract
npm run verify:sdk-drift
node --test test/sdkIntegration.test.mjs
```

From `waggle-sdk/`:

```bash
npm run check
```

Acceptance evidence:

- protocol SHA and compatibility metadata are updated when needed;
- SDK contract tests pass against generated artifacts;
- no SDK code imports Waggle core/runtime/control-plane internals;
- `compatibility-matrix.md` is updated for public protocol changes.

## Packaged Docker integration

Use this when the change affects Docker/package output, deployment scripts, local Desktop integration, PostgreSQL behavior, or anything that must be verified against the artifact actually started by users.

From source:

```bash
npm run package:dev
```

Then from the built package directory:

```bash
cd dist/packages/waggle-0.7.0-development
docker compose -f docker-compose.yml up -d --build
docker compose -f docker-compose.yml ps
```

Host API checks:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8787/waggle/v1/health"
Invoke-RestMethod -Uri "http://127.0.0.1:8787/waggle/v1/doctor"
Invoke-RestMethod -Uri "http://127.0.0.1:8787/waggle/v1/compatibility"
```

Acceptance evidence:

- `control-plane` and `postgres` are running/healthy;
- `/health` reports healthy storage;
- `/doctor` reports expected runtime/storage state;
- `/compatibility` reports the expected protocol version and SHA;
- container code contains the expected built change when verifying a fresh package.

## Live agent run smoke

Use this when validating Desktop-visible behavior, SSE/event-loop changes, model gateway changes, agent loop behavior, or real tool execution.

Required preconditions:

- local Waggle is running, preferably from the packaged Docker deployment;
- model credentials are configured through environment, CLI/Desktop local auth, or per-run `modelRequest.credential.inline_api_key` with `persist=false`;
- never echo or commit raw provider keys.

Minimum flow:

1. Create or reuse a Project.
2. Create a Project Session or session-bound run with the desired AgentPackage.
3. Create a Run with user input.
4. Subscribe to `/waggle/v1/runs/:runId/events:stream` or read `/waggle/v1/runs/:runId/events`.
5. Execute the run through `/waggle/v1/runs/:runId/execute` or an equivalent client/SDK call.
6. Fetch `/waggle/v1/runs/:runId/evidence`.

Acceptance evidence for a simple message run:

- `run.succeeded` exists;
- `run.failed` count is zero;
- `message.delta` and `message.completed` exist;
- final text contains the expected marker or task result;
- evidence has a run-scoped `workspaceViewId` for project/session flows.

Acceptance evidence for a tool run:

- `permission.decision.recorded` exists for the tool;
- `tool.call.started` and `tool.call.completed` exist;
- `tool.call.failed` count is zero unless the test intentionally exercises failure;
- tool output satisfies the ToolDefinition output schema;
- workspace/file operations or artifacts appear in evidence when workspace tools are used.

Shell failure regression coverage must additionally prove:

- missing/non-executable commands, invalid cwd, timeout, signal termination, and non-zero exit produce exactly one `tool.call.failed` and a failed ToolCall record;
- exit code zero with non-empty stderr remains `tool.call.completed` / succeeded;
- bounded stdout/stderr, exit code when present, and safe structured failure code/reason agree across ToolCall detail, public event, preview, audit, and evidence projections;
- the runtime receives the failed tool result and can continue the Agent loop, so a handled tool failure may still end with `run.succeeded`.

If a live run fails before tool events with `401` or similar provider errors, treat it as model credential/configuration failure, not a Tool Proxy failure. Re-run with valid per-run credentials or a verified environment-backed credential.

## Benchmark smoke boundary

Root `benchmarks/` is outside the `waggle/` source repository. Use it for benchmark/evaluation evidence, not as the ordinary source test gate.

While Waggle is running:

```bash
node benchmarks/scripts/waggle-native-smoke.mjs --waggle-root waggle --execute
```

A benchmark result is valid for Waggle only if the task is submitted to Waggle and completed through Waggle's run/execute loop with Waggle evidence proving the execution path, permission boundary, and trace.

## Choosing the minimum sufficient check

| Change type | Required minimum before handoff |
| --- | --- |
| Documentation only | Relevant docs reviewed plus `npm run diagnostics` if Waggle docs changed. |
| TypeScript implementation | `npm run check`. |
| API route or evidence projection | Targeted `controlPlaneApp` test plus `npm run check`; packaged Docker live API check if Desktop-visible. |
| Tool execution or permissions | Targeted `runtimeToolExecutor`/`permissionGuard` tests plus `npm run check`; live tool run if user-visible. |
| Run loop / SSE / runtime adapter | Targeted runtime/runner tests plus `npm run check`; live run smoke. |
| Package/deployment scripts | `npm run package:dev`, packaged Docker startup, `/health`, `/doctor`, `/compatibility`. |
| Public protocol or SDK contract | Waggle contract/drift checks, SDK `npm run check`, compatibility matrix update, then normal source gate. |
| Desktop integration dependency | Packaged Docker Waggle running, SDK/Desktop checks, live session/run/events/evidence validation. |

Do not declare completion from `health` alone when the change affects run execution, SSE, tools, permissions, or Desktop-visible behavior. Validate a real run and inspect product-visible events/evidence.

For high-frequency tool-loop changes, a single smoke Run is not sufficient. Use `WCP-TOOL-LIVE-001`: five independent standard Runs plus one 30+ ToolCall long chain, controlled failure matrix, exact lifecycle reconciliation, and zero-resource cleanup. PostgreSQL trace reads must remain query-bounded; a healthy endpoint does not prove high-history event paths are safe.
