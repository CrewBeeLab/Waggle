# BeeLoop

BeeLoop is CrewBeeLab's governed Agent Harness / Agent Control Plane for product-native Agent governance. It loads product-specific AgentPackages, runs each AgentRun inside an explicit RunPermissionBoundary, and makes Agent action permissioned, confirmable, explainable, auditable, reversible, private-first, and runtime-agnostic by design.

> BeeLoop is not a chat backend, model gateway, workflow engine, PI wrapper, product backend, or unlimited automation platform. It is the governed control plane that lets products safely own Agent capabilities.

## Current repository baseline

This repository is a TypeScript-first monorepo framework aligned to the BeeLoop Product Positioning v0.7 baseline. The workspace intentionally uses a small number of package boundaries: external contracts in `sdk`, internal harness logic in `core`, and the PI runtime adapter in `runtime-pi`.

- product and architecture docs that fix BeeLoop's boundaries;
- JSON contracts for a sample AgentPackage, sample ProductIntegration, sample Tool Registry, and security policy;
- core runtime helpers for RunPermissionBoundary compilation, unified AgentPackage author source compilation for agent/team/flow packages, package validation, tool registry validation, and Permission Guard decisions;
- strict TypeScript typecheck, diagnostics, tests, and build scripts that enforce the non-negotiable security constraints from the product positioning.

## v0.7 product positioning stance

BeeLoop exists to mature the governed Agent Harness boundary for product-specific AgentPackages without letting the Agent reach the host, database, shell, package configuration, permission configuration, product credentials, Product Backend, or arbitrary network. Product Backends keep business data, user confirmation, and deterministic writes; BeeLoop controls Agent execution governance, tool authorization, traceable decisions, per-run RunPermissionBoundary boundaries, sandbox policy, and ProductIntegration/package/tool contracts.

The files here are still contract skeletons unless a module explicitly exports executable behavior. There is no production HTTP server, PI SDK session, database repository, Kubernetes controller, Tool Proxy network call, model provider integration, or Developer Console UI yet.

## Repository map

```text
apps/
  control-plane/                  BeeLoop Fastify API boundary skeleton
  runner/                         Per-run sandbox runner boundary skeleton
  dev-console/                    Developer/Admin console boundary skeleton
charts/
  beeloop/                        Helm baseline for K3s/Kubernetes deployment
config/
   security.policy.json            BeeLoop default-deny security policy
   product-integration.sample.json Generic ProductIntegration seed
   tool-registry.sample.json       Generic sample Tool Registry seed
   package-registry.sample.json    Generic sample package registry seed
   worker-pools.sample.json        RunnerWorker pool scheduling seed
   sandbox-profiles.sample.json    SandboxProfile policy seed
docs/
  architecture.md                 Runtime/control-plane architecture
  current-implementation.md       Current code-level implementation baseline
  mvp-production-plan.md          Stepwise plan from v0.7 positioning-aligned skeleton to production-usable MVP
  api-contract.md                 Control Plane API surface
  saaa-package-contract.md        SaaA package bundle contract
  permission-model.md             Permission Guard model
  sandbox-runtime.md              Kubernetes sandbox model
  memory-plane.md                 Managed memory model
  tool-registry.md                Tool Registry and Tool Proxy model
  pi-adapter.md                   PI Adapter boundary
  pi-runtime-adapter-integration.md PI Runtime v0.7 dual-layer integration contract and milestones
  data-model.md                   BeeLoop-owned infrastructure tables
  observability.md                OpenTelemetry/metrics baseline
  engineering-framework.md        TypeScript-first engineering framework
  product-positioning.md          Engineering version of the product charter
  security-boundaries.md          Non-negotiable safety boundaries
  mvp-scope.md                    MVP scope and roadmap guardrails
examples/
   sample-agent-package/           Generic external Agent Package example
   product-tool-provider-template/ Generic Product Tool Provider template
   mock-product-callback/          Generic Product Callback template
   mock-runtime-agent/             Generic mock runtime package fixture
packages/
  sdk/                            AgentPackage SDK contract types, ProductIntegration contracts, RunPermissionBoundary contract, schema descriptors, JSON Schema registry, client seam
  core/                           BeeLoop core modules and pure contract logic, including unified AgentPackage author source compilation and session/worker/environment/sandbox/context/storage seams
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
- Long-term memory writes are proposal-only.
- Package/tool/policy evolution is proposal-based; Agents cannot self-authorize.
- PI is execution substrate only: production uses `PiCoreAdapter` / `pi-agent-core`; debug/prototype may use `PiCodingSdkAdapter` / `pi-coding-agent`; all tools still go through BeeLoop `RuntimeToolExecutor`.
- Only `packages/runtime-pi` may declare/import `@earendil-works/*` PI packages; `sdk` and `core` remain PI-free.
