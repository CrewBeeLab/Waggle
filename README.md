# Waggle — Governed AI Agent Harness & Agent Control Plane

[English](README.md) | [简体中文](README.zh-CN.md)

<p align="center">
  <img src="./WaggleIcon.png" alt="Waggle — Software-first Governed AI Agent Harness and Control Plane" width="160" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@crewbeelab/waggle-sdk"><img src="https://img.shields.io/npm/v/@crewbeelab/waggle-sdk?color=f6bb4d&amp;label=%40crewbeelab%2Fwaggle-sdk" alt="npm @crewbeelab/waggle-sdk" /></a>
  <a href="https://github.com/CrewBeeLab/Waggle/releases"><img src="https://img.shields.io/github/v/release/CrewBeeLab/Waggle?color=10b981" alt="GitHub Release" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=nodedotjs&amp;logoColor=white" alt="Node.js >= 24" />
  <img src="https://img.shields.io/badge/Deploy-SQLite%20%7C%20PostgreSQL%20%7C%20Docker-2496ED?logo=docker&amp;logoColor=white" alt="SQLite, PostgreSQL, and Docker Compose" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0 License" /></a>
</p>

Waggle is CrewBeeLab's **software-first, Project-first governed AI Agent Harness & Agent Control Plane**. It turns real software products into bounded, agent-operable skills (`Software as a Skill`) and runs `AgentPackages` inside `Projects` with compiled `RunPermissionBoundaries`, mandatory `Tool Proxy` enforcement, product-owned confirmations, and redacted audit evidence.

> **Software as a Skill. Agent soul, product control.**

Product teams keep 100% ownership of business databases, domain invariants, confirmation UX, final writes, and end-user experience. Waggle owns the governed execution lifecycle: `Project`, `AgentSession`, `AgentRun`, `RunModelSurface`, `RunProviderSurface`, `RunPermissionBoundary`, `Tool Proxy`, `Workspace Guard`, ordered `SSE` events, and `Governed Evidence`.

- Not a chat backend or LLM model gateway.
- Not a static workflow DAG engine.
- Not an unrestricted host-automation runtime.

**Available today:** TypeScript Control Plane (`Fastify` HTTP/SSE + OpenAPI), CLI & HTTP-first Developer Console, PI-backed agent execution substrate, SQLite & PostgreSQL storage profiles, Docker Compose deployment, and the published [`@crewbeelab/waggle-sdk`](https://www.npmjs.com/package/@crewbeelab/waggle-sdk) ([GitHub SDK repo](https://github.com/CrewBeeLab/waggle-sdk)).

---

## 30-Second Architect Preview: How Product Governance Works

### 1. Embed Governed Agent Runs in 15 Lines (`@crewbeelab/waggle-sdk`)

```ts
import { createWaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";

const waggle = createWaggleInteractiveClient({ apiBaseUrl: "http://127.0.0.1:8787", auth: { type: "none" } });
const project = await waggle.resolveProject({ displayName: "Acme Q4 Workspace", templateId: "product-provider-default" });

const run = await waggle.createRun({
  projectId: project.projectId,
  agentPackageId: "product.todo-manager",
  actorRef: "user:pm_lead_42",
  input: { task: "Archive duplicate backlog items and align Q4 milestone dates" },
  idempotencyKey: "msg:2026-12-09:001"
});

for await (const state of waggle.watchRun(run.runId)) {
  renderProductProposalsAndConfirmations(state); // Product UI renders domain confirmation; Product Backend performs final DB write
}
```

### 2. What Waggle Compiles & Enforces Per Run

```json
{
  "runId": "run_01J9XKA8G7P4M2",
  "projectId": "prj_01J9XK2SaaSWorkspace",
  "RunPermissionBoundary": {
    "defaultDecision": "deny",
    "allow": ["product.tasks.list", "workspace.read"],
    "confirmationRequired": ["product.tasks.propose_delta"],
    "deny": ["shell.exec", "product.db.raw_query"]
  },
  "pendingConfirmation": {
    "confirmationId": "cnf_01J9XKB29DELTA",
    "owner": "product_backend",
    "proposalSummary": "Archive 3 duplicate items & update 4 Q4 milestone dates"
  }
}
```

![Waggle Dev Console inspecting an active governed AgentRun, compiled RunPermissionBoundary, Tool Proxy decisions, SSE run events, and pending product confirmation](./assets/waggle-dev-console.png)

*Above: The built-in HTTP/SSE **Waggle Dev Console** (`/waggle/console`) inspecting live `RunEvents`, compiled `RunPermissionBoundary` rules, `Tool Proxy` decisions, and product-owned confirmation state.*

---

## Where Waggle Sits in the Agent Stack

Giving an agent a model key and raw backend APIs works for a weekend demo—and fails immediately in multi-tenant B2B or enterprise software. Here is how Waggle differs from adjacent infrastructure layers:

| Layer / Category | What It Solves Well | What It Does **Not** Solve | How Waggle Complements or Differs |
| --- | --- | --- | --- |
| **Raw MCP Servers** | Standard protocol for exposing tool schemas to agent clients | Does not compile per-run actor/project permission boundaries, pause/resume runs for product-owned business confirmations, or persist governed run evidence | Products can expose tools via Waggle's `Product Provider` protocol while every invocation is gated by `RunPermissionBoundary` + `Tool Proxy` |
| **LLM / Model Gateways** (e.g., LiteLLM, OpenRouter) | Unified LLM routing, retries, and provider key proxying | Zero awareness of product tool side effects, workspace file boundaries, or business confirmation semantics | Waggle separates `RunModelSurface` (sanitized model access) from `RunProviderSurface` (governed product capabilities) |
| **Workflow DAG Engines** (e.g., LangGraph, Temporal) | Deterministic state graphs and durable background job orchestration | Forces every user goal into pre-wired developer graphs rather than governed open-ended agent runs over a product capability surface | Waggle governs dynamic agent loops (`AgentPackage` + `AgentRun`) inside explicit per-run boundaries without hardcoding business workflows |
| **Raw Coding Agent Runtimes** (e.g., PI, OpenCode, Claude Code) | High-capability agent loop, streaming, and local developer ergonomics | Built for direct host operation rather than embedding safely behind a SaaS/enterprise product backend | Waggle hosts runtimes (currently **PI Core**) behind an adapter boundary (`toolProxyOnly: true`), disabling unsafe built-ins |

---

## Why Waggle: The Control Boundary

```mermaid
flowchart LR
  Client["Product UI / SDK / CLI / Desktop"] --> CP["Waggle Control Plane"]
  CP --> Run["Project / Session / AgentRun"]
  Run --> Model["RunModelSurface<br/>Model Gateway"]
  Run --> Boundary["RunPermissionBoundary"]
  Boundary --> Tool["Tool Proxy"]
  Boundary --> Workspace["Workspace Guard"]
  Tool --> Provider["Product Provider"]
  Provider --> Backend["Product Backend"]
  Run --> Evidence["Events / Confirmations / Artifacts / Evidence"]
  Evidence --> Client
```

Three architectural rules never bend:

```text
Product owns business.
Waggle owns governance.
Runtime owns mechanics.
```

1. **Software as a Skill**: Products expose named tools, bounded context, callbacks, and confirmation descriptions—never raw DB credentials or unrestricted internal clients.
2. **Enforced Per-Run Governance**: Catalog presence never implies execution authority. Every `AgentRun` compiles an immutable `RunPermissionBoundary` (`allow` / `deny` / `confirmation_required`).
3. **Durable Runs Beyond One HTTP Request**: Sessions, Runs, event cursors, leases, confirmations, and evidence persist in the Control Plane so browser tabs or desktop clients can disconnect and replay cleanly.
4. **Domain-Language Confirmations**: End users approve *"Apply Q4 milestone schedule changes?"* inside your Product UI—not raw internal prompts like `Allow tool product.todo.propose_delta?`.

---

## Quick Links

- [Documentation Index](docs/README.md)
- [Integrate a Product with `@crewbeelab/waggle-sdk`](docs/package/waggle-integration-manual.md)
- [Build, Deploy, and Operate](docs/user-guides/build-deploy-operate.md)
- [Run Tasks via CLI or HTTP/SSE](docs/user-guides/task-execution.md)
- [Configure Providers, Models, and Credentials](docs/user-guides/model-configuration.md)
- [Control Plane API Contract](docs/development/api-contract.md) · [Architecture](docs/development/architecture.md) · [Current Implementation & Known Gaps](docs/development/current-implementation.md)
- Chinese operator quickstart: [README.zh-CN.md](README.zh-CN.md) · [PACKAGE-QUICKSTART.zh-CN.md](PACKAGE-QUICKSTART.zh-CN.md)

---

## Core Concepts

| Concept | Meaning |
| --- | --- |
| `Project` | Typeless public work unit and governance container (`projectId` / `externalRef`). Clients never need internal Workspace IDs. |
| `AgentPackage` | Smallest versioned, evaluable, and releasable agent capability unit: mission, agents, tool needs, policy, output contract, and evals. |
| `AgentSession` | Durable conversation and work context within a `Project`. |
| `AgentRun` | One governed execution of an `AgentPackage` against a `Project`. |
| `RunModelSurface` | Sanitized, immutable model execution snapshot for one Run (raw keys never enter prompts, traces, or evidence). |
| `RunProviderSurface` | Product capability snapshot dynamically resolved for one Run. |
| `RunPermissionBoundary` | Final per-run execution boundary compiled from Project, package, actor, model, provider, tool, and global safety policies. |
| `Tool Proxy` | Mandatory exit gate for every runtime tool call: schema validation, permission check, confirmation pause/resume, idempotency, redaction, and audit. |
| `Workspace Guard` | Enforcement boundary for staged file reads, diff-first patches, artifacts, and governed shell operations. |
| `Evidence` | Product-safe account of stages, permission decisions, tool outcomes, artifacts, confirmations, and terminal result. |

---

## Two Integration Modes

| Concern | Product-Integrated Mode *(Primary)* | Direct Mode *(CLI / Desktop Workbench)* |
| --- | --- | --- |
| **User-facing surface** | Your existing Product UI | Waggle CLI / Desktop / Dev Console |
| **Confirmation owner** | Product UI & Product Backend | Waggle client |
| **Typical confirmation** | *"Apply this business change?"* | *"Allow this workspace patch or command?"* |
| **Final write owner** | Product Backend (deterministic domain commit) | Governed Workspace / Tool |

---

## Get Started

### Option A: One-Command Docker Compose (PostgreSQL + Control Plane)

Start a server-like local Control Plane + PostgreSQL 16 stack on port `8787`:

```bash
git clone https://github.com/CrewBeeLab/Waggle.git
cd Waggle
ZAI_API_KEY="your-optional-llm-key" docker compose up --build -d

curl http://127.0.0.1:8787/waggle/v1/health
# Open http://127.0.0.1:8787/waggle/console in your browser to inspect runs visually
```

*(For packaged release-channel Compose verification from source, see [`docs/user-guides/build-deploy-operate.md`](docs/user-guides/build-deploy-operate.md).)*

### Option B: Fast Local SQLite Process (Node.js `>=24` + `pnpm 11.1.2`)

```bash
corepack enable
corepack prepare pnpm@11.1.2 --activate
corepack pnpm install --frozen-lockfile
corepack pnpm build:ts
node scripts/start.mjs \
  --environment development \
  --profile desktop-local \
  --database sqlite \
  --host 127.0.0.1 \
  --port 8787
```

Verify health, diagnostics, and protocol compatibility:

```bash
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/compatibility
```

### Run Your First CLI or HTTP Task

```bash
export ZAI_API_KEY="your-key"
node apps/cli/dist/index.js connect zai \
  --env ZAI_API_KEY \
  --base-url https://open.bigmodel.cn/api/coding/paas/v4

node apps/cli/dist/index.js project open . --template desktop-default --server http://127.0.0.1:8787
node apps/cli/dist/index.js run "Inspect this project and summarize its purpose." \
  --package waggle.default-assistant \
  --server http://127.0.0.1:8787 \
  --trace --permission
```

Core HTTP/SSE lifecycle endpoints:

```text
POST /waggle/v1/projects
POST /waggle/v1/projects/:projectId/runs
POST /waggle/v1/runs/:runId/execute
GET  /waggle/v1/runs/:runId/events:stream
GET  /waggle/v1/runs/:runId/governed-evidence
```

---

## Deployment Profiles & Honest Maturity Scope

| Profile | Runtime | Storage | Intended Use |
| --- | --- | --- | --- |
| **Desktop Local** | Local Node.js process | SQLite | Fast local development and desktop sidecar embedding |
| **Advanced Local** | Docker Compose | PostgreSQL 16 | Private/local server-like integration verification |
| **Server Single Node** | Docker Compose | PostgreSQL 16 | Dedicated VM / single-node private deployment |

### Current Scope vs. Active Maturity Roadmap

- **Delivered today:** Project-first governed run lifecycle, PI-backed agent execution, model & Product Provider surfaces, default-deny `RunPermissionBoundary` + `Tool Proxy` + `Workspace Guard`, product confirmations, HTTP/SSE cursor replay, SQLite & PostgreSQL persistence, artifacts, governed evidence, CLI, Dev Console, and `@crewbeelab/waggle-sdk`.
- **Active roadmap (not claimed as finished today):** post-crash in-flight model context continuation, multi-worker distributed scheduling & HA, outbox callback delivery guarantees across network partitions, container-level sandboxes beyond workspace guards, additional runtime adapters beyond PI Core, and Kubernetes/Helm multi-tenant control. See [Current Implementation](docs/development/current-implementation.md).

---

## Repository Map & Verification

```text
apps/
  cli/                  HTTP-first CLI and local sidecar workflows
  control-plane/        Fastify Control Plane HTTP/SSE API & OpenAPI surface
  dev-console/          Zero-core-import HTTP/SSE Developer Inspection Console
  runner/               Isolated runner/worker execution boundary
packages/
  protocol/             Canonical public TypeScript contracts, Zod & JSON Schemas
  core/                 Governance, lifecycle, storage, Tool Proxy, Workspace Guard, evidence
  runtime-pi/           PI runtime adapter (toolProxyOnly: true) & model catalog bridge
config/                 Product-agnostic policy, sandbox, and tool registry samples
examples/               Sample AgentPackage, Product Provider template, and callback mocks
docs/                   Operator, SDK integration, API contract, and architecture manuals
```

Run the full repository verification gate:

```bash
corepack pnpm check
```

---

## CrewBeeLab Ecosystem & Engineering Deep Dives

- **[CrewBeeLab Website (`crewbee.art`)](https://www.crewbee.art)** — CrewBeeLab product ecosystem overview.
- **[CrewBeeLab/CrewBee](https://github.com/CrewBeeLab/CrewBee)** — Reusable AI Agent Team asset layer (roles, workflows, rules, independent review, and completion criteria for OpenCode and multi-harness previews).
- **[CrewBeeLab/waggle-sdk](https://github.com/CrewBeeLab/waggle-sdk)** — Public TypeScript client SDK ([`@crewbeelab/waggle-sdk` on npm](https://www.npmjs.com/package/@crewbeelab/waggle-sdk)).
- **Agent Harness Engineering Case Studies on `pystone.net`**:
  - [How to Evaluate an Agent Harness (Part 1): A Controlled Debugging Case Study on Context Overflow](https://www.pystone.net/en/notes/agent-harness-context-overflow-case-study/) ([中文版](https://www.pystone.net/notes/agent-harness-context-overflow-case-study/))
  - [How to Evaluate an Agent Harness (Part 2): Premise Verification, Uncertainty, and Human Judgment](https://www.pystone.net/en/notes/agent-harness-context-overflow-retrospective/) ([中文版](https://www.pystone.net/notes/agent-harness-context-overflow-retrospective/))

## Governance, Acknowledgements & License

- Built with appreciation for PI Core (used behind Waggle's runtime adapter boundary) and the open-source agent ecosystem.
- Governance & contributions: [CONTRIBUTING.md](CONTRIBUTING.md) · [GOVERNANCE.md](GOVERNANCE.md) · [TRADEMARKS.md](TRADEMARKS.md).
- Source code is licensed under the [Apache License 2.0](LICENSE).
