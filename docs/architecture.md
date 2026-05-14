# BeeLoop Architecture Baseline v0.1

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
| Runtime adapter | PI Adapter with built-in tools disabled |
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
  dev-console/       Developer/Admin console boundary
packages/
  runtime/           Run lifecycle
  runtime-pi/        PI Adapter
  registry/          Agent Package Registry
  tools/             Tool Registry + Tool Proxy
  permissions/       Permission Guard + Capability Token
  sandbox/           Kubernetes sandbox manager
  memory/            Memory Service + Context Packager
  models/            Model Gateway
  events/            Event Stream + callbacks
  trace/             Run Trace
  audit/             Infrastructure audit log
  evals/             Eval Runner
  proposals/         Change Proposal Service
  release/           Release Manager
  sdk/               SaaA contracts
  planbee-agent/     PlanBeeAgent package seed
charts/beeloop/      Helm deployment baseline
examples/            PlanBee and sample package examples
```

## Run lifecycle

```text
create run
  ↓
validate product caller
  ↓
load package version
  ↓
compile permission policy
  ↓
issue capability token
  ↓
create sandbox
  ↓
pack context
  ↓
start PI session with built-in tools disabled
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

## Non-negotiable security posture

- Default deny.
- Capability token required for every run-scoped tool call.
- PI built-in tools and untrusted extension discovery disabled in production.
- Sandbox has read-only root filesystem, no privilege escalation, no service account token, no host mount, no Docker socket, no Kubernetes API token, no DB/Redis/MinIO access, and no arbitrary internet egress.
- Business writes go through PlanBee Backend ActionPlan confirmation and deterministic executor.
- Memory writes are proposal-only unless policy and user/admin approval allow persistence.
- Agent package/tool/policy evolution is proposal-based; Agents cannot self-authorize.
