# BeeLoop Product Positioning v0.7

> Product Positioning Baseline. Updated 2026-05-23. This is the product baseline for engineering alignment; implementation details live in API, runtime, CAP, PRD, and integration documents.

## Final positioning

BeeLoop is CrewBeeLab's governed Agent Harness / Agent Control Plane for product-native Agent governance. It loads product-specific AgentPackages, runs each AgentRun inside an explicit RunPermissionBoundary, and turns Agent action into a permissioned, confirmable, explainable, auditable, reversible, private-first, runtime-agnostic product capability.

Short form: **BeeLoop lets Agents act within explicit RunPermissionBoundaries.**

English form: **BeeLoop is a governed Agent Harness that runs product-specific AgentPackages within explicit RunPermissionBoundaries.**

## Product category

BeeLoop belongs to the Governed Agent Runtime / Agent Control Plane / Product-native Agent Harness category. It is not a chat backend, model gateway, workflow DAG engine, MCP server, host automation platform, coding-agent runtime, product backend, PI wrapper, prompt pack, flat agent list, or a single product Agent module.

## Core judgment

The hard product problem is not that Agents are insufficiently smart; it is that once Agents can act, their actions must be bounded by product rules, permissions, confirmations, sandboxing, trace, and audit. BeeLoop therefore uses deny-by-default, explicit ProductIntegration, AgentPackage contracts, run-scoped RunPermissionBoundary compilation, Tool Proxy enforcement, Permission Guard decisions, SandboxProfile policy, Trace, Audit, Eval, Release, and rollback instead of prompt self-discipline.

## Ownership model

- Product owns business data, business entity lifecycle, final business writes, user confirmation, business authorization, and end-user UX.
- BeeLoop owns Agent run governance, AgentPackage loading, AgentSession and AgentRun lifecycle, RunPermissionBoundary compilation/explain, Tool Proxy, Permission Guard, Context Packager, Memory Policy, Runtime Adapter hosting, Trace/Audit, Eval, Release, and rollback metadata.
- Runtime owns execution mechanics only. PI is the priority runtime substrate, but BeeLoop is the governance control plane.
- AgentPackage owns capability definition. It cannot self-authorize, mutate its own policy, install tools, or publish itself.
- Product Tool Provider executes controlled business logic after BeeLoop validation and product-side confirmation where required.

## Core product objects

The product concepts are ProductIntegration, AgentPackage, AgentSession, AgentRun, RunPermissionBoundary, RunnerWorker, ExecutionEnvironment, SandboxProfile, Tool Proxy, Trace, and Audit.

RunPermissionBoundary is the only formal execution-boundary concept. `CapabilityToken`, `RunPermissionSnapshot`, `BoundaryClaims`, `PermissionToken`, `ExecutionToken`, `AccessToken`, and `RunToken` must not be used as product/API/schema/database concepts. If signing or remote validation is required, call it a signed, portable, or remotely verifiable RunPermissionBoundary.

## Tool enforcement path

All runtime tool calls must go through:

```text
Runtime Adapter
  -> RuntimeToolExecutor
  -> Tool Proxy
  -> Schema Validation
  -> RunPermissionBoundary Validation
  -> Permission Guard
  -> Confirmation Gate
  -> Rate Limit / Quota
  -> Idempotency
  -> Product Credential Injection
  -> Product Tool Provider
  -> Result Redaction
  -> Trace / Audit
  -> Runtime Adapter
```

Agent never receives product database access, product service credentials, arbitrary shell, arbitrary file access, arbitrary network, or direct Product Backend/API write authority.

## MVP non-negotiables

MVP must prove: load an AgentPackage; create AgentSession and AgentRun; compile RunPermissionBoundary for every AgentRun; route every tool call through Tool Proxy, permission validation, confirmation, and audit; return events, proposals, drafts, messages, or business effects safely to the product.

MVP must not compromise: no direct database access, no direct service credential access, no Tool Proxy bypass, no user-confirmation bypass, no Agent self-modification of package or permissions, no default shell, no default arbitrary file/network access, and all high-impact behavior must be traceable, explainable, and auditable.

## CAP / AgentPackage baseline

Small packages are preferred; do not use modes to hide unrelated duties. ProductIntegration and AgentPackage stay separate. Tools are product actions, not `product.api.call` or `manage_everything`. `model_context` and `runtime_context` are separate. Policy is not Prompt. Outputs must be schema-shaped. Evals must cover happy path, ambiguous request, and unsafe request. High-impact actions require confirmation rules.

## Runtime baseline

Production PI integration uses PiCoreAdapter. PiCodingSdkAdapter is limited to local development, Developer Console playground, PI exploration, and temporary demos. Runtime adapters must not define AgentPackage, own Tool Registry, sign/modify RunPermissionBoundary, call Product Tool Provider directly, hold product credentials, bypass Tool Proxy, or replace BeeLoop Trace/Audit semantics.

## Product power statements

- RunPermissionBoundary-centered Agent governance.
- Product-native Agent Harness.
- Session-centered and environment-aware runtime model.
- Tool Proxy as the enforcement boundary.
- Runtime-agnostic Control Plane.
- Governance-first, not automation-first.

## External expression

Preferred copy: **Run agents within boundaries.** **Agent power, product control.** **Governed agents for product systems.** BeeLoop is not letting Agents own the system; it lets the system safely own Agents.
