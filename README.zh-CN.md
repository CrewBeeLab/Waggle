# Waggle — 受控 AI Agent Harness 与 Agent Control Plane

[English](README.md) | [简体中文](README.zh-CN.md)

<p align="center">
  <img src="./WaggleIcon.png" alt="Waggle" width="180" />
</p>

> **Agent 有灵魂，产品有控制权。**
>
> Waggle 是软件产品优先的 governed Agent Harness / Agent Control Plane。它让产品能够在 Project 中运行 AgentPackage，并为每次运行提供明确的权限边界、强制工具出口、受控工作空间、确认流程和审计证据。

Waggle 把软件产品表达为 Agent 可操作的能力面，但不会让 Agent 变成产品后端。

产品团队继续拥有业务数据、业务规则、最终写入、确认体验和终端用户体验。Waggle 负责受控运行：Project、Session、Run、模型解析、工具执行、Workspace 访问、事件、证据和 runtime 托管。

它不是聊天后端。<br />
不是模型网关。<br />
不是工作流 DAG 引擎。<br />
也不是无限权限的主机自动化平台。

**当前已经提供：** TypeScript Control Plane、HTTP/SSE API、CLI 与参考客户端、PI-backed Agent 执行、SQLite 与 PostgreSQL 存储、Docker Compose 部署，以及公开的 [`@crewbeelab/waggle-sdk`](https://www.npmjs.com/package/@crewbeelab/waggle-sdk)。

---

## 为什么需要 Waggle

给 Agent 一个模型和一组工具，足以完成演示，但不足以构成产品。

真实产品接入必须回答更困难的问题：

- 本次 Run 可以使用哪些产品能力？
- 哪些文件、命令、网络目标和模型属于本次边界？
- 高影响动作应由谁确认？
- 客户端断开后，能否继续观察同一个 Run，而不是创建第二个 Run？
- 什么证据能够解释实际发生了什么？
- 产品能否在不交出数据库和凭证的前提下获得 Agent 能力？

Waggle 当前聚焦三项差异化产品力：

- **Software as a Skill**：产品只暴露聚焦的工具、上下文、回调和确认语义；Agent 通过受控能力面操作产品，产品保留业务所有权。
- **每次 Run 都有可执行治理边界**：每个 AgentRun 都会获得编译后的 `RunPermissionBoundary`。模型调用经过 Model Gateway，工具调用经过 Tool Proxy，Workspace 操作经过 Workspace Guard。
- **Project-first Agent Control Plane**：客户端通过 HTTP/SSE 使用 Project、Session、Run、事件、确认、制品和证据；内部 Workspace 与 worker 细节留在 Control Plane 边界内。

Waggle 以治理为先，而不是以自动化为先。只有当能力的权限、生命周期和证据仍然清晰时，更多能力才真正有价值。

### 控制边界

```mermaid
flowchart LR
  Client["产品 UI / SDK / CLI / Desktop"] --> CP["Waggle Control Plane"]
  CP --> Run["Project / Session / AgentRun"]
  Run --> Model["RunModelSurface<br/>Model Gateway"]
  Run --> Boundary["RunPermissionBoundary"]
  Boundary --> Tool["Tool Proxy"]
  Boundary --> Workspace["Workspace Guard"]
  Tool --> Provider["Product Provider"]
  Provider --> Backend["Product Backend"]
  Run --> Evidence["事件 / 确认 / 制品 / 证据"]
  Evidence --> Client
```

Runtime 执行 Agent loop；Waggle 定义并强制执行 Agent loop 周围的产品治理语义。

---

## 快速入口

- [文档索引](docs/README.md)
- [构建、部署与运维](docs/user-guides/build-deploy-operate.zh-CN.md)
- [通过 CLI 或 HTTP 执行任务](docs/user-guides/task-execution.zh-CN.md)
- [配置 Provider、模型与凭证](docs/user-guides/model-configuration.zh-CN.md)
- [通过 Waggle SDK 接入产品](docs/package/waggle-integration-manual.zh-CN.md)
- [Control Plane API 合同](docs/development/api-contract.md)
- [架构说明](docs/development/architecture.md)
- [当前实现与已知缺口](docs/development/current-implementation.md)
- [测试策略](docs/development/testing-strategy.md)
- [安装包快速手册](PACKAGE-QUICKSTART.zh-CN.md)

---

## 目录

- [Waggle 是什么](#waggle-是什么)
- [Waggle 解决什么问题](#waggle-解决什么问题)
- [核心概念](#核心概念)
- [核心能力](#核心能力)
- [两种接入模式](#两种接入模式)
- [一次 Run 如何工作](#一次-run-如何工作)
- [开始使用](#开始使用)
- [运行第一个任务](#运行第一个任务)
- [接入外部产品](#接入外部产品)
- [部署形态](#部署形态)
- [当前范围与路线图](#当前范围与路线图)
- [仓库结构](#仓库结构)
- [开发与验证](#开发与验证)
- [致谢](#致谢)

---

## Waggle 是什么

Waggle 是面向软件产品的 **Project-first governed Agent Harness**。

它面向外部的第一等工作单元是 `Project`。`AgentPackage` 定义一个聚焦的 Agent 能力，`AgentRun` 则让这个能力在 Project 上、明确且短期有效的 `RunPermissionBoundary` 中执行。

Waggle 位于产品/客户端与 Agent runtime 之间：

```text
Product UI / Product Backend / CLI / Desktop
  -> Waggle HTTP/SSE API
  -> Project / Session / AgentRun
  -> RunModelSurface + RunPermissionBoundary
  -> Runtime adapter
  -> Model Gateway + Tool Proxy + Workspace Guard
  -> 事件 / 确认 / 制品 / 证据
  -> 产品拥有的结果与最终业务写入
```

稳定的责任边界如下：

| 层级 | 拥有的职责 |
| --- | --- |
| 产品 | 业务数据、业务规则、用户身份、确认体验、最终写入、终端用户体验 |
| Waggle | AgentPackage 装载、Project/Session/Run 生命周期、模型与 Provider Surface、权限编译、工具与 Workspace 强制执行、事件、Trace、Audit、Evidence |
| Runtime | Agent loop、模型/工具调用机制、流式执行机制 |
| Protocol 与 SDK | 版本化合同和开发者接入体验 |

Waggle 当前使用 PI Core 作为生产执行基座。Runtime 语义被隔离在 adapter 边界之后，因此产品治理不会退化成 PI 私有配置。

---

## Waggle 解决什么问题

### 1. 产品能力需要比原始 API 更安全的表达方式

Agent 不应获得产品数据库、service credential 或任意 API client。

Waggle 允许产品通过 Product Provider 暴露命名化工具、有界上下文、回调和确认描述。Tool Proxy 只会调用当前 Run 已解析出的能力。

### 2. 工具列表不是执行边界

某个工具存在于 Catalog 中，不代表它对某个 Project、actor、AgentPackage 或 Run 可用。

Waggle 先解析 run-scoped 能力面，再编译 `RunPermissionBoundary`。Catalog 中存在、Provider 已安装或模型可用，都不会自动授予执行权限。

### 3. Agent 任务不应依附于一次 UI 请求

Desktop 窗口、浏览器标签页或某次 HTTP 请求都不应成为 Run 的权威所有者。

Waggle 在 Control Plane 中持久化权威的 Session、Run、事件、确认、lease 和 evidence 状态。客户端可以用稳定 ID 与 cursor 重放事件并恢复公开任务状态。

### 4. 高影响动作需要使用产品语义

普通产品用户不应该看到 `Allow tool product.todo.propose_delta?` 之类的内部问题。

在 Product-integrated Mode 中，Waggle 产生业务效果提案和确认事件；产品展示业务语义的确认界面、执行确定性的最终写入，并把结果作为证据回写。

### 5. 模型选择与凭证需要独立边界

LLM provider 不是 Product Provider。

Waggle 把 provider、model、endpoint、settings 和 credential reference 解析成经过脱敏的 `RunModelSurface`。Raw key 不会进入普通 Run 记录、prompt、trace、callback 或 evidence。

---

## 核心概念

| 概念 | 含义 |
| --- | --- |
| `Project` | 无类型的公开工作单元与治理容器。客户端操作 Project，不需要理解内部 Workspace ID。 |
| `AgentPackage` | 最小可版本化、可发布 Agent 能力单元：mission、agents、工具需求、policy、输出合同与 eval。 |
| `AgentSession` | Project 内可持久化的对话与工作上下文。 |
| `AgentRun` | AgentPackage 在某个 Project 上的一次受控执行。 |
| `RunModelSurface` | 单次 Run 的脱敏、不可变模型执行快照。 |
| `RunProviderSurface` | 单次 Run 动态解析出的产品能力快照。 |
| `RunPermissionBoundary` | 由 Project、package、actor、model、provider、tool 与全局 policy 输入编译出的最终执行边界。 |
| `Tool Proxy` | Agent tool call 的唯一出口，负责权限、确认、幂等、脱敏、trace 与 audit。 |
| `Workspace Guard` | 文件、patch、artifact 与 shell 等受控操作的强制执行边界。 |
| `Evidence` | 面向产品的安全证据，记录阶段、决策、工具结果、制品、确认与终态。 |

最重要的三条规则是：

```text
Product owns business.
Waggle owns governance.
Runtime owns mechanics.
```

---

## 核心能力

### 1. Project-first Run 生命周期

- 创建或 upsert 无类型 Project。
- 创建 Project Session 与 AgentRun。
- 使用 idempotency key 映射产品消息与 Run。
- 执行、取消、检查 Run，并收敛到唯一权威终态。
- 跨 Project 读取 active task snapshot 与可续传 attention feed。

### 2. AgentPackage Registry 与策略

- 注册并版本化 AgentPackage manifest。
- 校验、eval、release、rollback 和 deprecate package 版本。
- 通过稳定 `agentId` 选择 package 内 Agent。
- 将 package policy、runtime adapter 与产品业务代码分离。

### 3. 受控工具与 Workspace

- 默认拒绝的 Permission Guard。
- Runtime 的每次工具调用都经过 Tool Proxy。
- Workspace Guard 支持文件树、读取、搜索、patch、写入和 shell 工具。
- 文件修改采用 diff-first，并接入确认流程。
- Public tool preview 不暴露原始内部 payload。

### 4. Provider 与模型配置

- 根据 runtime 生成 provider/model catalog。
- 可复用 Model Connection，描述 provider、model、endpoint、scope 与 credential reference。
- 支持 run-scoped provider/model override，以及 `persist=false` 的 BYOK。
- Product Provider 与 LLM ModelProvider 是两个独立概念。
- 使用 secret reference，并对公开 evidence 脱敏。

### 5. 可观察、可复核的 Run

- 带 replay cursor 的有序 HTTP/SSE RunEvent。
- 面向产品的 conversation 与 tool lifecycle 投影。
- 确认流程暂停并恢复同一个 Run 与 ToolCall。
- Project Artifact Center 提供有界、hash 校验的预览与下载。
- 面向普通产品界面的 typed Governed Run Evidence。
- 面向开发者的 trace、audit、permission 与 explain API。

### 6. 产品与客户端接入

- 版本化 Control Plane HTTP API，以及 OpenAPI/schema endpoint。
- 面向 Browser、Node.js、Electron 和 Product Backend 的公开 TypeScript SDK。
- Provider authoring 与 HTTP Provider Protocol helper。
- 覆盖 Project、Run、事件、确认、证据与模型流程的 CLI。
- SQLite 本地进程和 Docker Compose/PostgreSQL 部署。

---

## 两种接入模式

### Direct Mode

Waggle Desktop 或 CLI 是用户直接使用的工作台。

适用于本地 Project、受控 Workspace 修改、shell 命令和开放式任务。Waggle 可以请求用户批准命令、文件修改或网络动作。批准后恢复同一个 ToolCall；拒绝则记录受控失败，且不会执行该操作。

### Product-integrated Mode

Waggle 运行在现有产品 UI 与 Backend 之后。

产品暴露最小能力面并保留业务所有权。Waggle 返回消息、进度、提案、确认、制品和证据。产品负责展示业务语言并执行最终业务写入。

| 关注点 | Direct Mode | Product-integrated Mode |
| --- | --- | --- |
| 用户界面 | Waggle CLI/Desktop | 产品 UI |
| 确认 owner | Waggle client | 产品 |
| 典型确认 | 是否允许这条命令或 patch？ | 是否应用这项业务变更？ |
| 最终写入 | 受控 Workspace/Tool | Product Backend |
| 模型配置 | 本地配置、Connection 或 Run 请求 | Package/Profile 默认值或 run-scoped 请求 |

---

## 一次 Run 如何工作

1. 客户端创建或解析一个 `Project`。
2. 客户端创建 `AgentRun`，也可以复用现有 Session。
3. Waggle 解析 AgentPackage、agent、model、Product Provider 能力、Workspace view 与 actor context。
4. Waggle 编译并持久化 `RunPermissionBoundary`。
5. Runtime 通过选定 adapter 启动 Agent loop。
6. 模型调用经过 Model Gateway；工具调用经过 Tool Proxy；Workspace 操作经过 Workspace Guard。
7. Waggle 发出有序公开事件，并记录 permission、tool、confirmation、artifact、trace 与 audit evidence。
8. Run 进入 succeeded、failed、cancelled、expired 或 waiting for confirmation。
9. 产品可以提交已经确认的业务效果，并把结果关联到本次 Run evidence。

客户端负责展示和控制 Run，但不实现第二套 tool loop，也不成为 Run 的权威所有者。

---

## 开始使用

### 环境要求

- Node.js `>=24`
- Corepack 与 pnpm `11.1.2`
- PostgreSQL 部署需要 Docker Desktop 或 Docker Engine + Compose
- 真实模型 Run 需要 LLM provider credential

### 使用 SQLite 快速启动本地 Control Plane

在仓库根目录执行：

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

在另一个终端中验证：

```bash
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/compatibility
```

### 使用 PostgreSQL 启动完整本地服务

先构建新的 development package，再部署这个精确产物：

```bash
corepack pnpm package:dev
cd dist/packages/waggle-0.7.0-development
node scripts/deploy.mjs \
  --environment development \
  --target compose \
  --profile developer-lite \
  --database postgres \
  --apply
```

这是推荐的 server-like 本地路径。先构建 package，才能保证镜像包含当前源码，而不是旧的解压产物。

完整说明见：[构建、部署与运维](docs/user-guides/build-deploy-operate.zh-CN.md)。

---

## 运行第一个任务

Control Plane 启动后，先配置 credential reference：

```bash
export ZAI_API_KEY="your-key"
node apps/cli/dist/index.js connect zai \
  --env ZAI_API_KEY \
  --base-url https://open.bigmodel.cn/api/coding/paas/v4
```

创建或打开 Project：

```bash
node apps/cli/dist/index.js project open . \
  --template desktop-default \
  --server http://127.0.0.1:8787
```

运行真实任务：

```bash
node apps/cli/dist/index.js run \
  "Inspect this project and summarize its purpose." \
  --package waggle.default-assistant \
  --server http://127.0.0.1:8787 \
  --trace \
  --permission
```

同一生命周期也可以通过直接 HTTP 调用：

```text
POST /waggle/v1/projects
POST /waggle/v1/projects/:projectId/runs
POST /waggle/v1/runs/:runId/execute
GET  /waggle/v1/runs/:runId/events:stream
GET  /waggle/v1/runs/:runId/governed-evidence
```

完整 curl 与 PowerShell 示例见：[通过 CLI 或 HTTP 执行任务](docs/user-guides/task-execution.zh-CN.md)。

不要提交 raw provider key。请使用环境变量引用、本机 auth、外部 secret manager、Model Connection，或 `persist=false` 的 run-scoped `inline_api_key`。

---

## 接入外部产品

安装公开 SDK：

```bash
pnpm add @crewbeelab/waggle-sdk
```

创建 interactive client：

```ts
import { createWaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";

const waggle = createWaggleInteractiveClient({
  apiBaseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8787",
  auth: { type: "none" }
});

const project = await waggle.resolveProject({
  displayName: "Product workspace",
  templateId: "product-provider-default"
});

const run = await waggle.createRun({
  projectId: project.projectId,
  agentPackageId: "product.todo-manager",
  actorRef: "user:123",
  input: { task: "Organize this week's tasks" },
  idempotencyKey: "message:123"
});

for await (const state of waggle.watchRun(run.runId)) {
  renderProductState(state);
}
```

完整产品接入通常还需要：

1. 一个职责聚焦的 AgentPackage。
2. 一个提供命名化工具、上下文、回调和确认描述的 Product Provider。
3. Provider contract tests。
4. Project 映射与 idempotency key。
5. 产品拥有的确认流程和确定性最终写入。
6. Public event、artifact 与 evidence 渲染。

请从 [Waggle 接入手册](docs/package/waggle-integration-manual.zh-CN.md) 开始。

---

## 部署形态

| 形态 | Runtime | 存储 | 用途 |
| --- | --- | --- | --- |
| Desktop Local | 本地 Node 进程 | SQLite | 快速本地开发与 Desktop sidecar |
| Advanced Local | Docker Compose | PostgreSQL | 私有/本地 server-like 部署与集成验证 |
| Server Single Node | Docker Compose | PostgreSQL | 独立 VM/服务器部署 |

Control Plane 默认监听 `8787`；Compose 部署中的 PostgreSQL 默认使用 `5432`。

Kubernetes、多节点高可用和托管 Waggle Cloud 不是当前默认交付承诺。

---

## 当前范围与路线图

Waggle 当前已经交付 Project-first 受控运行基线：真实 PI-backed Run、模型与 Provider 选择、受控 Tool/Workspace、确认、HTTP/SSE 观察、SQLite/PostgreSQL 持久化、Artifact、Evidence、CLI/SDK 接入、Package 校验和单节点部署。

以下方向仍属于成熟度建设，而不是已经完成的产品承诺：

- Control Plane 进程崩溃后的完整模型上下文重建与继续执行。
- 生产级多 worker 调度、远程 runner 认证和高可用。
- 跨故障与跨部署的完整 callback/outbox 交付保证。
- 更完整的 secret store、模型配额/成本统计和 provider health policy。
- 超出当前 governed workspace 边界的容器/进程 sandbox 生命周期。
- PI Core 与 mock/debug 路径之外的更多 runtime adapter。
- Kubernetes/Helm 部署与企业多租户管理。

长期方向包括：可恢复的长任务 Agent Control Plane、具有相同或更窄权限边界的父子 Run 编排、更完整的 memory/context 治理、更广泛的 AgentPackage 生态和更多 runtime adapter。

当前可执行事实以 [当前实现](docs/development/current-implementation.md) 为准。

---

## 仓库结构

```text
apps/
  cli/                  HTTP-first CLI 与本地 sidecar 流程
  control-plane/        Fastify Control Plane API
  dev-console/          开发者检查界面
  runner/               Runner/worker 执行边界
packages/
  protocol/             权威公开合同与 schema
  core/                 治理、生命周期、存储、工具与 evidence
  runtime-pi/           PI runtime adapter 与 model catalog bridge
config/                 产品无关的 policy 与 registry 示例
docs/
  user-guides/          构建、部署、任务与模型指南
  package/              安装包运维与产品接入文档
  development/          架构、合同、实现与测试文档
examples/               AgentPackage 与 Product Provider 示例
scripts/                构建、打包、部署、诊断与验收脚本
test/                   单元、合同、集成与 runloop 测试
```

产品专属业务代码和 AgentPackage 应位于产品仓库中；Waggle core 保持产品无关。

---

## 开发与验证

常用检查：

```bash
corepack pnpm diagnostics
corepack pnpm test
corepack pnpm typecheck
corepack pnpm build
corepack pnpm check
```

`corepack pnpm check` 是完整仓库门禁。公开 Protocol 变更还必须通过 SDK contract-drift 校验。

CI 基线包括 TypeScript build、diagnostics、tests、复杂 Tool Run E2E、typecheck、package build、contract tests、SQLite/PostgreSQL deployment smoke，以及存在 provider key 时的可选 live model smoke。

---

## 致谢

Waggle 感谢 PI 与更广泛的开源 Agent 生态。

PI Core 是 Waggle 当前的生产执行基座。Waggle 工作在另一层：它拥有 Project、Run、权限、工具、Workspace、事件、确认和证据语义，使软件产品可以使用 Agent runtime，同时不放弃产品控制权。
