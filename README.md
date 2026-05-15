# BeeLoop

BeeLoop is CrewBeeLab's safety-first Agent Harness and Agent Control Plane for private-first Agent-native products. It loads product Agent Packages, runs them through a governed runtime boundary, and ensures every tool call, memory operation, package change, and high-impact action remains permissioned, auditable, and reversible by design.

> BeeLoop is not a business backend and not an unlimited automation platform. It is the controlled runtime base that lets products safely own Agent capabilities.

## Current repository baseline

This repository is initialized as a TypeScript-first monorepo framework for BeeLoop v0.1. Core source is TypeScript, production/runtime execution uses compiled JavaScript output, and the first executable scope is intentionally small:

- product and architecture docs that fix BeeLoop's boundaries;
- JSON contracts for the PlanBeeAgent package, PlanBee tool registry, and security policy;
- core runtime helpers for capability-token issuance, package validation, tool registry validation, and Permission Guard decisions;
- strict TypeScript typecheck, diagnostics, tests, and build scripts that enforce the non-negotiable security constraints from the product positioning.

## v0.1 product stance

BeeLoop v0.1 exists to safely run PlanBeeAgent without letting the Agent reach the host, database, shell, package configuration, permission configuration, or arbitrary network. PlanBee keeps business data and business writes; BeeLoop controls Agent execution, tool authorization, traceable decisions, sandbox assumptions, and package/tool contracts.

## Repository map

```text
apps/
  control-plane/                  BeeLoop Fastify API boundary skeleton
  dev-console/                    Developer/Admin console boundary skeleton
charts/
  beeloop/                        Helm baseline for K3s/Kubernetes deployment
config/
  security.policy.v0.1.json       BeeLoop default-deny security policy
  tools.planbee.v0.1.json         Governed PlanBee Tool Registry seed
docs/
  architecture.md                 Runtime/control-plane architecture
  api-contract.md                 Control Plane API surface
  saaa-package-contract.md        SaaA package bundle contract
  permission-model.md             Permission Guard model
  sandbox-runtime.md              Kubernetes sandbox model
  memory-plane.md                 Managed memory model
  tool-registry.md                Tool Registry and Tool Proxy model
  pi-adapter.md                   PI Adapter boundary
  data-model.md                   BeeLoop-owned infrastructure tables
  observability.md                OpenTelemetry/metrics baseline
  engineering-framework.md        TypeScript-first engineering framework
  planbee-integration.md          BeeLoop/PlanBee ownership boundary
  product-positioning.md          Engineering version of the product charter
  security-boundaries.md          Non-negotiable safety boundaries
  v0.1-scope.md                   MVP scope and roadmap guardrails
examples/
  planbee-agent-loader/           PlanBee Backend run creation example
  sample-agent-package/           Future product package example
packages/
  runtime/                        Run lifecycle package skeleton
  runtime-pi/                     PI Adapter package skeleton
  registry/                       Package Registry package skeleton
  tools/                          Tool Registry + Tool Proxy package skeleton
  permissions/                    Permission Guard package skeleton
  sandbox/                        Sandbox Manager package skeleton
  memory/                         Memory Service package skeleton
  models/                         Model Gateway package skeleton
  events/                         Event Stream package skeleton
  trace/                          Run Trace package skeleton
  audit/                          Infrastructure Audit Log skeleton
  evals/                          Eval Runner package skeleton
  proposals/                      Change Proposal package skeleton
  release/                        Release Manager package skeleton
  sdk/                            SaaA SDK contract types
  planbee-agent/                  PlanBeeAgent Package seed
scripts/
  build-contract-files.mjs          Build contract workspace file and hash adapter
  build-manifest-contract.mjs       Build manifest construction and verification contract
  build.mjs                       Validates contracts and emits dist manifest
  diagnostics.mjs                 Repository/product-boundary diagnostics
  verify-build.mjs                Verifies emitted build manifest integrity
src/
  capabilityToken.ts              Per-run capability-token helper
  contracts.ts                    Shared constants and trace vocabulary
  packageRegistry.ts              Agent Package validation helpers
  permissionGuard.ts              allow / ask / deny decision engine
  toolRegistry.ts                 Tool Registry validation and pattern matching
test/
  buildManifest.test.mjs           Build manifest contract regression tests
  permissionGuard.test.mjs        Security and package-contract regression tests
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
- Capability tokens are per-run, short-lived, and narrower than user/service tokens.
- PlanBeeAgent cannot call `fs.*`, `shell.*`, `database.*`, `network.*`, `http.fetch_any`, `redis.*`, `object_store.*`, `kubernetes.*`, `docker.*`, `agent_package.*`, `permission_policy.*`, `tool_registry.*`, `model_gateway.keys.*`, `model_provider.*`, `sandbox.escape`, or `settings.update`.
- Decision Council mode cannot call Todo or ActionPlan tools.
- Business writes remain owned by PlanBee Backend and require product-side confirmation.
- Long-term memory writes are proposal-only.
- Package/tool/policy evolution is proposal-based; Agents cannot self-authorize.
