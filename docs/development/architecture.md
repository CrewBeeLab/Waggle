# Architecture

Waggle is a product-native governed Agent Harness / Agent Control Plane. Product UI and Product Backend create sessions/runs and receive callbacks; Waggle validates AgentPackage, ProductIntegration, Tool Registry, required RunPermissionBoundary, sandbox policy, runtime adapter, trace, audit, eval, proposal, and release contracts.

Core package boundaries remain small: `packages/protocol`, `packages/core`, and `packages/runtime-pi`. Product-specific Agent Packages and Tool Providers live outside Waggle core and are represented locally only by sample/template/mock fixtures.

The implementation architecture follows this stable split:

- `packages/protocol` owns external TypeScript contracts, schema descriptors, and client seams.
- `packages/core` owns product-agnostic governance rules, registries, sessions, runs, permissions, runtime contracts, storage seams, trace/audit seams, memory, proposals, eval, and release logic.
- `packages/runtime-pi` is the only workspace package that may import PI packages; sdk/core stay runtime-agnostic.
- `apps/control-plane` owns Fastify API composition and route seams, with concrete HTTP route registration separated from declarative route inventory.
- `apps/runner` owns the sandbox/run-envelope execution boundary and adapter selection seams.
- `Dockerfile` and `docker-compose.yml` own the current advanced local / single-node server deployment baseline with PostgreSQL.

Agents remain constrained callers: they do not receive product credentials, direct database access, default shell/filesystem/network access, package or permission mutation rights, or authority to bypass Tool Proxy. Product Backend remains responsible for business writes and user confirmation.

## Target evolution

The implementation should converge on a durable service kernel rather than bind Agent work to a single client process:

```mermaid
flowchart TB
  Clients["SDK / CLI / Desktop / Web / Mobile / Automation"] --> Protocol["Versioned Protocol + compatibility metadata"]
  Protocol --> ControlPlane["Durable Control Plane"]
  ControlPlane --> Lifecycle["Session / Run / Event / Evidence / Recovery"]
  ControlPlane --> Orchestrator["Queue / Budgets / Parent-child orchestration"]
  Orchestrator --> NodeA["Registered RunnerWorker / ExecutionEnvironment A"]
  Orchestrator --> NodeB["Registered RunnerWorker / ExecutionEnvironment B"]
  NodeA --> ToolProxy["Tool Proxy + RunPermissionBoundary"]
  NodeB --> ToolProxy
  ToolProxy --> Providers["Product Tool Providers / governed native tools"]
```

The architecture consequences are:

- AgentSession, AgentRun, event sequence, evidence, and terminal state are Control Plane-owned durable records; no CLI or Desktop window owns their lifetime.
- Multiple clients may observe or control a run through the same canonical contract, subject to actor authorization and idempotency.
- Concurrency is explicit scheduling state with isolation, backpressure, budgets, and cancellation rather than an accidental property of multiple processes.
- Parent/child orchestration is represented in the run model. Every child records its parent, model, budget, workspace view, tools, stop conditions, and an equal-or-narrower RunPermissionBoundary; evidence rolls up without erasing provenance.
- Remote machines and sandboxes extend the existing RunnerWorker, ExecutionEnvironment, and SandboxProfile model with authenticated enrollment/trust metadata, declared capabilities, health, compatibility, secret locality, and revocation. Network reachability alone never confers authority, and a new scheduling object requires the normal Protocol contract-change process.
- Voice, artifacts, dynamic UI, and future client modalities remain typed inputs and outputs over the same kernel rather than new execution backends.
- Development hot reload may accelerate AgentPackage/skill/tool iteration, but a run always pins the exact activated digest, effective configuration, and policy evidence.

This target is sequenced, not a claim about current maturity. The cross-repository rationale and stages live in the workspace-level `docs/product-evolution-principles.md`; current executable truth remains in [current-implementation.md](./current-implementation.md).
