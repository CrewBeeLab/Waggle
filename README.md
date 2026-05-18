# BeeLoop

BeeLoop is CrewBeeLab's safety-first Agent Harness and Agent Control Plane for private-first Agent-native products. It loads product Agent Packages, runs them through a governed runtime boundary, and ensures every tool call, memory operation, package change, and high-impact action remains permissioned, auditable, and reversible by design.

> BeeLoop is not a business backend and not an unlimited automation platform. It is the controlled runtime base that lets products safely own Agent capabilities.

## Current repository baseline

This repository is initialized as a TypeScript-first monorepo framework for the BeeLoop v0.5 contract skeleton. The workspace intentionally uses a small number of package boundaries: external contracts in `sdk`, internal harness logic in `core`, and the PI runtime adapter in `runtime-pi`.

- product and architecture docs that fix BeeLoop's boundaries;
- JSON contracts for a sample Agent Package, sample Product Integration, sample Tool Registry, sample Product Boundary, and security policy;
- core runtime helpers for optional capability-token issuance, unified AgentPackage author source compilation for agent/team/flow packages, package validation, tool registry validation, and Run Permission Boundary / Permission Guard decisions;
- strict TypeScript typecheck, diagnostics, tests, and build scripts that enforce the non-negotiable security constraints from the product positioning.

## v0.5 product-agnostic stance

BeeLoop v0.5 exists to mature the Agent Harness boundary for any external single-entry AgentPackage without letting the Agent reach the host, database, shell, package configuration, permission configuration, Product Integration, Product Boundary, or arbitrary network. Product Backends keep business data, business confirmation, and deterministic writes; BeeLoop controls Agent execution, tool authorization, traceable decisions, session/run permission boundaries, sandbox policy, and package/tool/product-integration contracts.

The v0.5 files added here are still contract skeletons unless a module explicitly exports executable behavior. There is no real HTTP server, PI SDK session, database repository, Kubernetes controller, Tool Proxy network call, Model Gateway, or UI yet.

## Repository map

```text
apps/
  control-plane/                  BeeLoop Fastify API boundary skeleton
  runner/                         Per-run sandbox runner boundary skeleton
  dev-console/                    Developer/Admin console boundary skeleton
charts/
  beeloop/                        Helm baseline for K3s/Kubernetes deployment
config/
   security.policy.v0.5.json       BeeLoop default-deny security policy
   product-integration.sample.v0.5.json Generic Product Integration seed
   tool-registry.sample.v0.5.json  Generic sample Tool Registry seed
   package-registry.sample.v0.5.json Generic sample package registry seed
   product-boundary.sample.v0.5.json Generic Product Boundary seed
   worker-pools.sample.v0.5.json RunnerWorker pool scheduling seed
   sandbox-profiles.sample.v0.5.json SandboxProfile policy seed
docs/
  architecture.md                 Runtime/control-plane architecture
  current-implementation.md       Current code-level implementation baseline
  mvp-production-plan.md          Stepwise plan from v0.5 contract skeleton to production-usable MVP
  api-contract.md                 Control Plane API surface
  saaa-package-contract.md        SaaA package bundle contract
  permission-model.md             Permission Guard model
  sandbox-runtime.md              Kubernetes sandbox model
  memory-plane.md                 Managed memory model
  tool-registry.md                Tool Registry and Tool Proxy model
  pi-adapter.md                   PI Adapter boundary
  pi-runtime-adapter-integration.md PI Runtime v0.2 dual-layer integration contract and milestones
  data-model.md                   BeeLoop-owned infrastructure tables
  observability.md                OpenTelemetry/metrics baseline
  engineering-framework.md        TypeScript-first engineering framework
  product-positioning.md          Engineering version of the product charter
  security-boundaries.md          Non-negotiable safety boundaries
  v0.1-scope.md                   MVP scope and roadmap guardrails
examples/
   sample-agent-package/           Generic external Agent Package example
   product-tool-provider-template/ Generic Product Tool Provider template
   mock-product-callback/          Generic Product Callback template
   mock-runtime-agent/             Generic mock runtime package fixture
packages/
  sdk/                            Agent Package SDK contract types, Product Integration/Product Boundary contracts, Run Permission Boundary contract, schema descriptors, JSON Schema registry, client seam
  core/                           BeeLoop core modules and pure contract logic, including unified AgentPackage author source compilation and session/worker/environment/sandbox/context/storage seams
  runtime-pi/                     PI Adapter package with real PI import boundary, production pi-core and debug pi-coding-sdk layers, message/tool/event/model bridge seams
scripts/
  build-contract-files.mjs          Build contract workspace file and hash adapter
  build-manifest-contract.mjs       Build manifest construction and verification contract
  build.mjs                       Validates contracts and emits dist manifest
  diagnostics.mjs                 Repository/product-boundary diagnostics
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
- RunPermissionBoundary is required per run; CapabilityToken is an optional short-lived carrier for part of that boundary and is narrower than user/service tokens.
- Agent Packages cannot call `fs.*`, `shell.*`, `database.*`, `network.*`, `http.fetch_any`, `redis.*`, `object_store.*`, `kubernetes.*`, `docker.*`, `agent_package.*`, `permission_policy.*`, `tool_registry.*`, `model_gateway.keys.*`, `model_provider.*`, `sandbox.escape`, or `settings.update`.
- Product namespace restrictions are enforced by Product Integration, Product Boundary, and Tool Registry contracts.
- Business writes remain owned by Product Backend and require product-side confirmation.
- Long-term memory writes are proposal-only.
- Package/tool/policy evolution is proposal-based; Agents cannot self-authorize.
- PI is execution substrate only: production uses `PiCoreAdapter` / `pi-agent-core`; debug/prototype may use `PiCodingSdkAdapter` / `pi-coding-agent`; all tools still go through BeeLoop `RuntimeToolExecutor`.
- Only `packages/runtime-pi` may declare/import `@earendil-works/*` PI packages; `sdk` and `core` remain PI-free.
