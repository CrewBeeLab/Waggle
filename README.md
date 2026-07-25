# Waggle — Governed AI Agent Harness & Agent Control Plane

Waggle is CrewBeeLab's software-first, Project-first governed **AI Agent Harness / Agent Control Plane** for product-native agent governance. It turns product software into agent-operable skills and runs AgentPackages inside Projects with explicit RunPermissionBoundaries, Tool Proxy enforcement, product-owned confirmations, and audit evidence.

> Waggle is not a chat backend, model gateway, workflow engine, MCP server, PI wrapper, product backend, coding-agent runtime, or unlimited automation platform. It is the governed control plane that lets product systems safely own Agent capabilities: Agent power, product control.

## Current repository baseline

This repository is a TypeScript-first monorepo implementation aligned to the root Waggle product and MVP docs. The workspace intentionally uses a small number of package boundaries: canonical public contracts in `protocol`, internal harness logic in `core`, and the PI runtime adapter in `runtime-pi`.

- product and architecture docs that fix Waggle's boundaries;
- JSON contracts for a sample AgentPackage, sample ProductIntegration, sample Tool Registry, and security policy;
- core runtime helpers for RunPermissionBoundary compilation, unified AgentPackage author source compilation for agent/team/flow packages, package validation, tool registry validation, and Permission Guard decisions;
- strict TypeScript typecheck, diagnostics, tests, and build scripts that enforce the non-negotiable security constraints from the product positioning.

## Product positioning stance

Waggle exists because Agent capabilities are becoming productized before Agent governance has become productized. Its product stance is governance-first, not automation-first: product backends keep business data, user confirmation, deterministic writes, and end-user UX; Waggle controls Agent execution governance, tool authorization, traceable decisions, per-run RunPermissionBoundary boundaries, sandbox policy, ProductIntegration/package/tool contracts, Trace/Audit, Eval, Release, and runtime adapter hosting.

The cross-repository product baseline lives in root `../docs/product-positioning.md`, with MVP production requirements captured in root `../docs/mvp-prd.md`. This repository keeps implementation details in focused framework, API, runtime, storage, permission, and deployment documents under local `docs/`.

The files here are still contract skeletons unless a module explicitly exports executable behavior. The current implementation includes local PI core execution and a first Model Gateway/provider selection path, but there is still no Kubernetes controller, fully typed PostgreSQL repository implementation beyond the current storage adapter, production Tool Proxy network deployment, secret-store-backed model credential resolver, or Developer Console UI yet.

## Repository map

```text
apps/
  control-plane/                  Waggle Fastify API boundary skeleton
  runner/                         Per-run sandbox runner boundary skeleton
  dev-console/                    Developer/Admin console boundary skeleton
Dockerfile                       Control Plane container image for Compose server deployments
docker-compose.yml               Advanced local / single-node server deployment with PostgreSQL
config/
   security.policy.json            Waggle default-deny security policy
   product-integration.sample.json Generic ProductIntegration seed
   tool-registry.sample.json       Generic sample Tool Registry seed
   package-registry.sample.json    Generic sample package registry seed
   worker-pools.sample.json        RunnerWorker pool scheduling seed
   sandbox-profiles.sample.json    SandboxProfile policy seed
docs/
  architecture.md                 Runtime/control-plane architecture
  current-implementation.md       Current code-level implementation baseline
  api-contract.md                 Control Plane API surface
  permission-model.md             Permission Guard model
  sandbox-runtime.md              Sandbox policy model
  memory-plane.md                 Managed memory model
  tool-registry.md                Tool Registry and Tool Proxy model
  pi-adapter.md                   PI Adapter boundary
  pi-runtime-adapter-integration.md PI Runtime dual-layer integration contract and milestones
  data-model.md                   Waggle-owned infrastructure tables
  observability.md                OpenTelemetry/metrics baseline
  engineering-framework.md        TypeScript-first engineering framework
examples/
   sample-agent-package/           Generic external Agent Package example
   product-tool-provider-template/ Generic Product Tool Provider template
   mock-product-callback/          Generic Product Callback template
   mock-runtime-agent/             Generic mock runtime package fixture
  packages/
  protocol/                       Canonical public contracts: AgentPackage, ProductIntegration, ToolDefinition, RunPermissionBoundary, schema descriptors, JSON Schema registry, client seam
  core/                           Waggle core modules and pure contract logic, including unified AgentPackage author source compilation and session/worker/environment/sandbox/context/storage seams
  runtime-pi/                     PI Adapter package with real PI import boundary, production pi-core and debug pi-coding-sdk layers, message/tool/event/model bridge seams
scripts/
  build-contract-files.mjs          Build contract workspace file and hash adapter
  build-manifest-contract.mjs       Build manifest construction and verification contract
  build.mjs                       Validates contracts and emits dist manifest
  diagnostics.mjs                 Repository/product positioning diagnostics
  verify-build.mjs                Verifies emitted build manifest integrity
test/
  buildManifest.test.mjs           Build manifest contract regression tests
  agentPackageAuthorSource.test.mjs Unified AgentPackage author format compiler tests
  permissionGuard.test.mjs        Security and package-contract regression tests
  piRuntimeAdapter.test.mjs        PI adapter framework and safety invariant tests
```

## Scripts

```bash
npm run diagnostics
npm test
npm run typecheck
npm run build
npm run check
```

The framework declares Node.js 24 LTS, TypeScript, Fastify, and Zod as the production stack. Core tests and diagnostics run against compiled JavaScript in `dist/`; TypeScript source is the contract source of truth.

## Non-negotiables encoded in this baseline

- Default-deny permission decisions.
- RunPermissionBoundary is required per run and is the minimum short-lived execution boundary; it is not a user/service token.
- Agent Packages cannot call `fs.*`, `shell.*`, `database.*`, `network.*`, `http.fetch_any`, `redis.*`, `object_store.*`, `kubernetes.*`, `docker.*`, `agent_package.*`, `permission_policy.*`, `tool_registry.*`, `model_gateway.keys.*`, `model_provider.*`, `sandbox.escape`, or `settings.update`.
- Product namespace restrictions are enforced by ProductIntegration and Tool Registry contracts.
- Business writes remain owned by Product Backend and require product-side confirmation.
- Ordinary users should see product results such as cards, drafts, candidates, confirmations, and outcomes, not Harness internals.
- Long-term memory writes are proposal-only.
- Package/tool/policy evolution is proposal-based; Agents cannot self-authorize.
- PI is execution substrate only: production uses `PiCoreAdapter` / `pi-agent-core`; debug/prototype may use `PiCodingSdkAdapter` / `pi-coding-agent`; all tools still go through Waggle `RuntimeToolExecutor`.
- Only `packages/runtime-pi` may declare/import `@earendil-works/*` PI packages; `sdk` and `core` remain PI-free.
