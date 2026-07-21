# Engineering Framework

Waggle is TypeScript-first, schema-first, contract-first, policy-first, product-governance-first, and governance-first before automation-first.

This document is the Waggle repository implementation alignment layer. It translates product and MVP intent into repository structure, implementation boundaries, naming rules, and verification gates without copying product marketing prose into implementation contracts.

## Product iteration method

Waggle should invest heavily in stable primitives, but structural rewrites must be earned by evidence rather than fashion or competitor versioning. A public object or subsystem may be redesigned when repeated real-use workarounds show that the current boundary is accidental, the replacement simplifies several surfaces, and compatibility, migration, rollback, and vertical-slice verification are defined.

For every new public primitive or structural change, the design record must cover:

1. user/job and invariant;
2. viable alternative shapes and relevant prior art;
3. lifecycle plus failure, cancellation, retry, and recovery semantics;
4. permission, credential, data, and execution-node trust consequences;
5. trace, audit, metrics, and evidence requirements;
6. Protocol, SDK, Control Plane, and client compatibility/migration impact;
7. latency, token, compute, storage, and operator cost;
8. the smallest contract-tested end-to-end slice.

AI-assisted exploration may broaden alternatives and challenge assumptions. Named human owners remain accountable for product, security, compatibility, and release decisions.

Quality begins with an explicit decision to care about details. Design/review effort should scale with primitive reuse, security impact, migration cost, and failure blast radius; indiscriminate abstraction or over-design of local details is not the goal.

Build shared primitives before multiplying client surfaces: durable lifecycle and recovery, resumable events/evidence, delegation-safe permission envelopes, concurrency/budgets, parent-child orchestration, multi-client synchronization, governed execution nodes, then richer modalities and artifacts. A client must consume these primitives rather than create its own backend semantics.

Quality gates must measure accepted governed outcomes, trust, recovery, evidence completeness, useful concurrency, and cost per accepted outcome. Token consumption or synthetic model benchmarks may be diagnostic signals, but neither is a standalone product-success measure.

## Product/framework implementation baseline

Waggle is implemented as a governed Agent Harness / Agent Control Plane, not as a product backend, chat backend, host automation clone, or generic model proxy. The repository must keep the formal product object model aligned to:

- `ProductIntegration`: product access contract, tool namespace, callback/context/confirmation/data-boundary policy, and service-auth boundary.
- `AgentPackage`: single-entry, releasable, evaluable Agent capability package. It does not encode modes or a flat agent list.
- `AgentSession`: product-session-bound Agent context, world, memory refs, permission history, runtime refs, and environment binding.
- `AgentRun`: one execution turn inside an `AgentSession`; it is not a process, sandbox, package, or product integration.
- `RunPermissionBoundary`: the only formal run-scoped execution boundary and the source of truth for per-run tool decisions.
- `RunnerWorker`, `ExecutionEnvironment`, and `SandboxProfile`: execution resource, operable world, and isolation policy. Workers are not created per package by default.
- `Tool Proxy`: the only runtime tool-call exit, enforcing schema validation, boundary validation, Permission Guard, confirmation, idempotency/rate controls, credential injection, redaction, trace, and audit.
- `Trace` and `Audit`: durable explanation and responsibility records for every security-relevant Agent action.

The current implementation is aligned to the Protocol / SDK-first MVP baseline. It intentionally keeps the engineering surface versionless where names describe concepts: config sample names, build artifacts, schema descriptor ids, repository ids, and module names do not encode product-document versions. Package versions, release versions, dependency versions, and chart package versions may still carry version values.

## Alignment rules for product documents

When converting product/framework prose into implementation documents, apply these rules before adding or changing code:

1. Use `ProductIntegration` for product access and integration contracts.
2. Use `RunPermissionBoundary` for every execution-boundary concept.
3. Keep framework names concept-based, not product-positioning-version-based.
4. Treat product-specific examples as examples only; core, sdk, runtime, config, charts, scripts, tests, and README stay product-agnostic.
5. Do not introduce legacy aliases, compatibility surfaces, or duplicated route names unless there is an explicit migration layer; current MVP routes must use the canonical paths in `api-contract.md`, route metadata, and protocol artifacts.
6. Document implementation maturity precisely: current contract skeleton, executable pure checks, scaffolded runtime seams, and intentionally missing production subsystems must remain distinguishable.
7. Keep Product Backend ownership explicit: business databases, business entity lifecycle, user confirmation, deterministic business writes, and end-user UX remain outside Waggle.

## Framework layer map

The current repository maps the product framework to implementation layers as follows:

| Framework layer | Current implementation home | Current maturity |
| --- | --- | --- |
| SDK contracts and schema descriptors | `packages/protocol` | TypeScript contracts, JSON Schema descriptors, Zod runtime schema seams |
| Core policy/registry/session/runtime/storage seams | `packages/core` | Pure validators, compilers, repository contracts, storage adapter seams |
| PI runtime integration | `packages/runtime-pi` | Real PI core execution path plus guarded debug/playground seams; production hardening continues without giving PI governance ownership |
| Product-facing Control Plane | `apps/control-plane` | Executable Project-first, package, product-integration, run, evidence, tool, worker, and explain route set with route inventory drift checks |
| Runner execution boundary | `apps/runner` | Run envelope loading, PI core/debug adapter seams, sandbox/job boundaries |
| Dev Console | `apps/dev-console` | Placeholder app boundary only |
| Deployment hardening | `Dockerfile`, `docker-compose.yml` | Docker Compose + PostgreSQL baseline for advanced local and single-node server deployments |
| Samples and templates | `examples`, `config` | Product-agnostic sample AgentPackage, ProductIntegration, tools, worker pools, sandbox profiles |

The repository does not yet claim enterprise-grade production persistence, callback delivery, Kubernetes job lifecycle orchestration, a full Dev Console UI, or mature multi-runtime parity. Current executable pieces include local/SQLite storage, Docker Compose/PostgreSQL server packaging, in-memory repository contracts, real PI core loop smoke coverage, Model Gateway credential-ref threading, governed RuntimeToolExecutor / Tool Proxy execution, mock and HTTP Product Tool Provider clients, and trace/audit evidence suitable for MVP validation.

## Control Plane and route alignment

Control Plane implementation now exposes the Project-first MVP route set while keeping lower-level session-bound run routes available for migration and integration testing:

- AgentPackage registry routes are canonical under `/waggle/v1/packages`.
- Projects are product-facing work units under `/waggle/v1/projects`; Workspaces remain internal execution state.
- Project-first run creation is canonical under `/waggle/v1/projects/:projectId/runs`.
- Direct run creation under `/waggle/v1/runs` is implemented for requests carrying Waggle-generated `projectId`.
- Session-bound run creation through `/waggle/v1/sessions/:sessionId/runs` remains available as an internal lower-level compatibility path; public SDK run creation is projectId-first.
- Internal Workspace debug endpoints live under `/waggle/internal/v1/*` and are not ordinary product-facing APIs.
- Run boundary inspection uses `/waggle/v1/runs/:runId/run-permission-boundary` and aggregate permission views use `/waggle/v1/runs/:runId/permissions`.
- Product-owned confirmation results use canonical `/waggle/v1/runs/:runId/confirm`; `/confirmations` is a legacy compatibility alias only.
- Explain routes are canonical under `/waggle/v1/explain/*`; `/waggle/v1/dev/explain/*` remains a legacy Developer Console alias.
- System storage diagnostics live at `/waggle/v1/system/storage` and must not expose secrets.
- `apps/control-plane/src/server.ts` owns app composition and lifecycle; `apps/control-plane/src/http-routes.ts` owns concrete Fastify route registration; `apps/control-plane/src/routes/*` owns declarative route inventory.

Internal route-registration helpers should not be re-exported as public SDK or app barrel API unless they become a formal contract.

## Runtime and tool-call alignment

Runtime adapters are execution mechanics only. They must not define AgentPackage policy, own Tool Registry, modify RunPermissionBoundary, call Product Tool Provider directly, hold product credentials, bypass Tool Proxy, or replace Waggle trace/audit semantics.

The runtime tool path remains:

```mermaid
flowchart LR
  RuntimeAdapter[Runtime Adapter] --> RuntimeToolExecutor[RuntimeToolExecutor]
  RuntimeToolExecutor --> ToolProxy[Tool Proxy]
  ToolProxy --> SchemaValidation[Schema Validation]
  SchemaValidation --> BoundaryValidation[RunPermissionBoundary Validation]
  BoundaryValidation --> PermissionGuard[Permission Guard]
  PermissionGuard --> ConfirmationGate[Confirmation Gate]
  ConfirmationGate --> Idempotency[Rate Limit / Quota / Idempotency]
  Idempotency --> CredentialInjection[Product Credential Injection]
  CredentialInjection --> ToolProvider[Product Tool Provider / Builtin Tool / Native Harness Tool]
  ToolProvider --> Redaction[Result Redaction]
  Redaction --> TraceAudit[Trace / Audit]
  TraceAudit --> RuntimeAdapter
```

Production PI integration defaults to `PiCoreAdapter`. `PiCodingSdkAdapter` is reserved for local development, playground, integration validation, and temporary demos. PI resource discovery, project settings, auth files, extension discovery, and built-in host tools remain disabled or replaced by Waggle-controlled in-memory/model/tool boundaries.

## Storage and repository alignment

Repository keys, table names, and storage profile metadata must describe Waggle concepts directly. `run_permission_boundaries` is the formal storage concept for run-scoped permission boundaries. `createInMemoryWaggleRepositories()` reuses the shared repository-set factory so in-memory repositories and durable adapters follow the same key/id rules.

Storage profiles must keep the API contract stable across Local Control Plane and Server Control Plane deployments. The storage diagnostics route may expose profile and capability metadata, but never database URLs, product credentials, provider API keys, or secret material.

## Source and runtime boundary

- Core source code is TypeScript.
- Runtime execution uses compiled JavaScript output under root `dist/` and package-local `dist/` directories.
- Tests and diagnostics import compiled artifacts to avoid relying on Node.js TypeScript type stripping.
- JavaScript is allowed for small repository scripts and tests, but not for Waggle core modules under `packages/core/src` such as Permission Guard, RunPermissionBoundary, Tool Registry, Package Registry, Runtime, Memory, Trace, Sandbox, or Product Adapter contracts.

## Required gates

```bash
npm run diagnostics
npm test
npm run typecheck
npm run build
```

The current gate model is:

1. `build:ts` compiles TypeScript project references.
2. diagnostics validate repository shape, security invariants, package manifests, tool registry contracts, and TS-only core source.
3. tests validate the compiled JS contract behavior.
4. typecheck runs each TypeScript project with `tsc -p <project>/tsconfig.json --noEmit` under strict settings.
5. build emits and verifies the Waggle MVP-aligned contract manifest.

The build manifest rules live in `scripts/build-manifest-contract.mjs`; workspace file and hash access lives in `scripts/build-contract-files.mjs`; command scripts such as `build.mjs` and `verify-build.mjs` only orchestrate those boundaries.

## TypeScript strictness

The base compiler configuration enables strict checks including `strict`, `noImplicitAny`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `useUnknownInCatchVariables`, and `verbatimModuleSyntax`.

## Architecture optimization contract

Waggle engineering changes must improve clarity without turning the repository into an architecture showcase. The default posture is functional equivalence, minimal necessary structure, and verifiable boundaries.

### Cohesion and responsibility boundaries

- Keep contract rules separate from host adapters. For example, build manifest construction and verification rules live in `scripts/build-manifest-contract.mjs`, while workspace file loading, manifest read/write, and hashing live in `scripts/build-contract-files.mjs`.
- Command scripts should orchestrate stable operations; they should not duplicate domain rules. `build.mjs` and `verify-build.mjs` are expected to remain thin entrypoints.
- A module should have one primary reason to change. If a file changes for both contract semantics and filesystem mechanics, split the responsibilities before adding behavior.

### Coupling and knowledge boundaries

- Rule modules should depend on plain data and explicit collaborators, not on process state, filesystem paths, or command-line side effects.
- Adapter modules may know about paths, files, hashes, process output, or host runtime details, but should not own Waggle contract semantics.
- Public entrypoints should stay canonical after internal files are reorganized; do not add old aliases for removed concepts.

### Naming and file placement

- Prefer domain names over generic names: use `build-manifest-contract` and `build-contract-files`, not `utils`, `helpers`, or `common`.
- File names must state the stable responsibility: contract rule, filesystem adapter, command entrypoint, or regression test.
- Avoid naming a module after an implementation detail unless that detail is the module boundary, such as `files` for filesystem-backed build contract access.

### Minimalism and extension

- Do not introduce a new abstraction unless it removes real duplication, isolates a real boundary, or improves verification.
- Do not prebuild plugin systems, service layers, or framework-style hierarchies without at least one concrete extension pressure.
- Prefer pure functions for contract rules. They are easier to test, reuse, and verify without mocking host state.

### Verification as architecture

- Build artifacts that encode release or security contracts must be generated and then verified against source inventory and hashes.
- Any refactor of contract generation must include regression coverage for both the valid path and at least one stale/tampered artifact path.
- `npm run check` is the minimum closure gate for framework changes: diagnostics, tests, typecheck, build, and build verification must all pass.

### Durable and distributed invariants

- The initiating client does not own run lifetime; reconnect and multi-client observation use persisted sequence/idempotency contracts.
- Concurrent runs do not share mutable context, credentials, workspace effects, or permission state implicitly.
- A delegated child run can only preserve or narrow its parent's RunPermissionBoundary.
- Scheduling to another machine requires authenticated RunnerWorker/execution-environment identity, declared capability, policy match, compatibility, and revocation handling; network access or SSH reachability is insufficient.
- Development hot reload never removes production digest pinning, validation, evaluation, release evidence, or rollback.
- Artifact, voice, or generated-UI inputs cannot bypass schema validation, product-owned confirmation, or Trace/Audit.

## Runtime validation stance

TypeScript protects development-time contracts; it does not replace runtime validation. Waggle still validates external JSON contracts for Agent Package manifests, Product Integration manifests, Tool Registry entries, security policy, required RunPermissionBoundaries, and Permission Guard requests. `packages/protocol` now declares both JSON Schema contracts and an initial Zod runtime schema seam for RunRequest, RunPermissionBoundary, and ReleaseRequest; full OpenAPI/Product SDK generation remains a future milestone.
