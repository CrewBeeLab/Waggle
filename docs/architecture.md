# BeeLoop Architecture Baseline v0.3

BeeLoop is an independent, runtime-agnostic Agent Control Plane. PlanBee is the first product integration; PlanBeeAgent is a SaaA Agent Package running on BeeLoop; PI is the first runtime adapter and never owns BeeLoop's permission system.

## Architecture contract

```text
PlanBee Web → PlanBee Backend → BeeLoop Control Plane → per-run Sandbox → PI Adapter
                                      │
                                      ├─ Package Registry
                                      ├─ Tool Registry / Tool Proxy
                                      ├─ Permission Guard / Capability Token
                                      ├─ Memory Service / Context Packager
                                      ├─ Model Gateway
                                      ├─ Event Stream / Run Trace
                                      ├─ Eval Runner / Proposal Service / Release Manager
                                      └─ Developer Console
```

The core boundary is unchanged across versions:

```text
PlanBee Backend owns business data and deterministic writes.
BeeLoop owns Agent execution governance.
PlanBeeAgent owns product-specific Agent behavior definition.
Agent never owns the system.
```

## Technology baseline

| Layer | Baseline |
| --- | --- |
| Language | TypeScript |
| Runtime | Node.js 24 LTS |
| API framework | Fastify |
| Schema | Zod + JSON Schema |
| Runtime adapter | PI Adapter v0.2: production `PiCoreAdapter` / `pi-agent-core`, debug `PiCodingSdkAdapter` / `pi-coding-agent` |
| Registry/trace DB | PostgreSQL 18 |
| Vector memory | pgvector 0.8.2+ |
| Cache/queue | Redis 8 |
| Sandbox orchestration | K3s / Kubernetes Job |
| Observability | OpenTelemetry Collector |
| Deployment | Helm Chart |

## Repository layout

```text
apps/
  control-plane/     BeeLoop API boundary
  runner/            Per-run sandbox runner boundary
  dev-console/       Developer/Admin console boundary
packages/
  sdk/               SaaA contracts for external consumers
  core/              Internal BeeLoop modules: runtime, registry, tools,
                      permissions, sandbox, context, storage, memory, models,
                      events, trace, audit, evals, proposals, release
  runtime-pi/        PI Adapter v0.2: only PI import boundary, core/coding-sdk adapters plus tool/event/message/model bridges
charts/beeloop/      Helm deployment baseline
examples/
  planbee-agent/     PlanBeeAgent SaaA package example
  planbee-agent-loader/
  sample-agent-package/
```

Workspace packages intentionally stay limited to `sdk`, `core`, and runtime adapters. BeeLoop core capabilities are internal modules under `packages/core/src/<module>` until they require independent publication, dependency isolation, external consumption, or deployment.

Current v0.3 contract alignment keeps dependency direction as `sdk ← core ← runtime-pi ← apps`; `sdk` declares external type/schema/client contracts, `core` declares runtime-agnostic harness contracts, `runtime-pi` is the only PI import boundary, and apps wire plans without owning core policy.

The current v0.3 repository state is a contract skeleton. It names the control-plane, runner, SDK schema/client, core context/storage, and PI Runtime v0.2 adapter seams. `packages/runtime-pi` now declares/imports real PI packages as API anchors, but the repository does not yet provide a real Fastify server, PI SDK/core execution, persistence repository, Tool Proxy network service, Model Gateway, or Developer Console UI.

## Run lifecycle

```text
create run
  ↓
queued
  ↓
validating
  ↓
validate product caller
  ↓
load package version
  ↓
package_loading
  ↓
compile permission policy
  ↓
policy_compiling
  ↓
issue capability token
  ↓
capability_issued
  ↓
create sandbox
  ↓
pack context
  ↓
start production PiCoreAdapter loop with BeeLoop-owned AgentContext / AgentTool[]
  ↓
streaming / waiting_tool / waiting_permission / waiting_product_confirmation
  ↓
intercept every tool call through Tool Proxy
  ↓
Permission Guard returns allow / ask / deny
  ↓
emit product callbacks and persist trace
  ↓
destroy sandbox
  ↓
complete / fail / cancel run
```

The source-level `RunStatus` also includes `expired`; current code declares these lifecycle states and orchestration stages but does not yet execute a persisted state machine.

## Non-negotiable security posture

- Default deny.
- Capability token required for every run-scoped tool call.
- PI built-in tools and untrusted extension discovery disabled in production.
- Production PI runs use `PiCoreAdapter` / `pi-agent-core`; `PiCodingSdkAdapter` is reserved for dev, debug, prototype, and playground paths.
- Only `packages/runtime-pi` can import `@earendil-works/pi-*`; `sdk` and `core` stay runtime-agnostic.
- BeeLoop owns AgentContext/messages/tools/events/memory/trace/retry/resume/sandbox; PI owns runtime mechanics only.
- BeeLoop durable logs, not PI session JSONL, are the resume/retry source.
- PI custom-tool runs use exact BeeLoop tool names and always execute through RuntimeToolExecutor / Tool Proxy.
- Sandbox has read-only root filesystem, no privilege escalation, no service account token, no host mount, no Docker socket, no Kubernetes API token, no DB/Redis/MinIO access, and no arbitrary internet egress.
- Business writes go through PlanBee Backend ActionPlan confirmation and deterministic executor.
- Memory writes are proposal-only unless policy and user/admin approval allow persistence.
- Agent package/tool/policy evolution is proposal-based; Agents cannot self-authorize.
