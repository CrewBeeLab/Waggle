# Waggle — 受控 AI Agent Harness 与 Agent Control Plane

[English](README.md) | [简体中文](README.zh-CN.md)

<p align="center">
  <img src="./WaggleIcon.png" alt="Waggle — 软件产品优先的受控 AI Agent Harness 与控制面" width="160" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@crewbeelab/waggle-sdk"><img src="https://img.shields.io/npm/v/@crewbeelab/waggle-sdk?color=f6bb4d&amp;label=%40crewbeelab%2Fwaggle-sdk" alt="npm @crewbeelab/waggle-sdk" /></a>
  <a href="https://github.com/CrewBeeLab/Waggle/releases"><img src="https://img.shields.io/github/v/release/CrewBeeLab/Waggle?color=10b981" alt="GitHub Release" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=nodedotjs&amp;logoColor=white" alt="Node.js >= 24" />
  <img src="https://img.shields.io/badge/Deploy-SQLite%20%7C%20PostgreSQL%20%7C%20Docker-2496ED?logo=docker&amp;logoColor=white" alt="SQLite, PostgreSQL, and Docker Compose" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0 License" /></a>
</p>

**Waggle** 是 CrewBeeLab 面向真实软件产品的 **Software-first、Project-first 受控 AI Agent Harness 与 Agent Control Plane**。它把外部软件产品表达为受边界约束的 Agent 可操作能力面（`Software as a Skill`），让 `AgentPackage` 在 `Project` 中运行，并通过编译期生成的 `RunPermissionBoundary`、强制唯一出口 `Tool Proxy`、产品侧业务确认（Product Confirmation）与脱敏审计证据（`Governed Evidence`），让产品安全拥有 Agent 灵魂。

> **软件即能力。Agent 有灵魂，产品有控制权。（Software as a Skill. Agent soul, product control.）**

产品研发团队继续 100% 拥有业务数据库、业务规则、确认交互界面、最终业务写库与终端用户体验；Waggle 专注托管受控运行生命周期：`Project`、`AgentSession`、`AgentRun`、`RunModelSurface`、`RunProviderSurface`、`RunPermissionBoundary`、`Tool Proxy`、`Workspace Guard`、有序 `SSE` 事件流与可审计证据。

- 它不是普通聊天后端或 LLM 模型网关；
- 不是固定连线的工作流 DAG 引擎；
- 也不是拥有无限系统权限的主机自动化平台。

**当前已可交付运行：** TypeScript Control Plane（`Fastify` HTTP/SSE + OpenAPI）、CLI 与内置 HTTP 开发者控制台（Dev Console）、基于 PI Core 的受控执行基座、SQLite 与 PostgreSQL 双存储配置、Docker Compose 部署，以及已发布至 npm 的公开 SDK [`@crewbeelab/waggle-sdk`](https://www.npmjs.com/package/@crewbeelab/waggle-sdk)（[SDK 仓库](https://github.com/CrewBeeLab/waggle-sdk)）。

---

## 30 秒架构师速览：Waggle 如何管住产品里的 Agent？

### 1. 15 行代码将受控 Agent 嵌入现有产品（`@crewbeelab/waggle-sdk`）

```ts
import { createWaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";

const waggle = createWaggleInteractiveClient({ apiBaseUrl: "http://127.0.0.1:8787", auth: { type: "none" } });
const project = await waggle.resolveProject({ displayName: "Acme Q4 产品工作区", templateId: "product-provider-default" });

const run = await waggle.createRun({
  projectId: project.projectId,
  agentPackageId: "product.todo-manager",
  actorRef: "user:pm_lead_42",
  input: { task: "归档重复需求项并对齐 Q4 里程碑排期" },
  idempotencyKey: "msg:2026-12-09:001"
});

for await (const state of waggle.watchRun(run.runId)) {
  renderProductProposalsAndConfirmations(state); // 由产品 UI 渲染业务确认卡片；由产品后端执行最终写库
}
```

### 2. 每次 `AgentRun` 动态编译并强制执行的权限与确认契约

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
    "proposalSummary": "归档 3 条重复需求并更新 4 个 Q4 里程碑日期"
  }
}
```

![Waggle Dev Console 开发者控制台实机界面：展示实时 RunEvents、编译后的 RunPermissionBoundary、Tool Proxy 拦截决策与待确认业务提案](./assets/waggle-dev-console.png)

*上图：内置纯 HTTP/SSE 驱动的 **Waggle Dev Console**（`/waggle/console`），可实时检视 `AgentRun` 事件流、当次 `RunPermissionBoundary` 编译结果、`Tool Proxy` 放行/暂停状态及产品侧确认记录。*

---

## Waggle 在 Agent 技术栈中的位置（与相邻层的边界对比）

给 Agent 一把模型密钥和裸后端 API 足以跑通 Demo，但一旦进入真实多租户 SaaS 或企业内部系统就会立刻失控。下表说明 Waggle 与常见组件的职责边界：

| 组件类别 | 擅长解决什么 | 无法替代什么 | Waggle 的差异与协同关系 |
| --- | --- | --- | --- |
| **原生 MCP Server** | 统一向 Agent 客户端暴露工具 Schema 的通信协议 | 不负责按单次 Run/用户动态编译最小权限边界，不负责高危写操作的业务确认暂停与恢复，也不沉淀产品级审计证据 | 产品通过 `Product Provider` 暴露受控能力面，每次工具调用强制经过 `RunPermissionBoundary` + `Tool Proxy` 审计 |
| **大模型网关**（如 LiteLLM、OpenRouter） | 多模型路由、限流重试与 API Key 代理 | 完全不感知业务工具副作用、文件工作区越界或产品写库确认 | Waggle 将脱敏模型面（`RunModelSurface`）与受控产品能力面（`RunProviderSurface`）严格解耦 |
| **工作流 DAG 引擎**（如 LangGraph、Temporal） | 预定义状态图与确定性后台任务编排 | 难以直接作为面向多产品复用的 `Project-first` 动态 Agent 能力包控制面 | Waggle 治理开放式 `AgentPackage` 运行边界，无需把每个用户意图硬编码成死板流程图 |
| **底层 Coding Runtime**（如 PI、OpenCode、Claude Code） | 强大的 Agent Loop、流式推理与本地终端开发体验 | 默认面向直接操作本机环境设计，不能直接裸露在 SaaS 产品后端之后 | Waggle 将底层 Runtime（当前为 **PI Core**）隔离在 Adapter 之后（强制 `toolProxyOnly: true`，禁用不安全内置直连工具） |

---

## 控制边界与三条铁律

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

```text
Product owns business.    （产品拥有业务数据、确认体验与最终写入）
Waggle owns governance.   （Waggle 拥有运行边界、工具强制出口与审计证据）
Runtime owns mechanics.   （Runtime 只负责底层循环机制，不反向定义产品治理）
```

---

## 快速入口

- [文档总索引](docs/README.md) · [安装包快速手册](PACKAGE-QUICKSTART.zh-CN.md)
- [通过 `@crewbeelab/waggle-sdk` 接入外部产品](docs/package/waggle-integration-manual.zh-CN.md)
- [构建、部署与运维指南](docs/user-guides/build-deploy-operate.zh-CN.md)
- [通过 CLI 或 HTTP/SSE 执行任务](docs/user-guides/task-execution.zh-CN.md)
- [配置 Provider、模型与凭证](docs/user-guides/model-configuration.zh-CN.md)
- [Control Plane API 合同](docs/development/api-contract.md) · [架构说明](docs/development/architecture.md) · [当前实现与已知边界](docs/development/current-implementation.md)

---

## 核心概念与两种接入模式

| 核心概念 | 职责定义 |
| --- | --- |
| `Project` | 面向外部产品的第一等无类型工作单元（支持 `externalRef` 映射），外部系统无需感知内部 `Workspace`。 |
| `AgentPackage` | 最小可版本化、可评估、可发布与回滚的 Agent 能力包（含 mission、工具需求、policy、输出契约与 eval）。 |
| `AgentSession` / `AgentRun` | Project 内持久化的会话上下文，以及某次具体的受控运行实例（支持断线后基于 cursor 重放 SSE 事件流）。 |
| `RunPermissionBoundary` | 每次 Run 启动前由 Project、Package、Actor、Provider 与全局安全策略联合编译出的唯一执行边界（默认拒绝 `default-deny`）。 |
| `Tool Proxy` / `Workspace Guard` | 所有工具调用与文件/Shell 操作的强制唯一出口，统一执行权限判定、确认挂起、幂等保护、脱敏与审计记录。 |
| `Evidence` | 面向产品安全脱敏后的完整执行证据包（阶段、权限判定、工具结果、制品哈希与确认终态）。 |

- **Product-integrated Mode（主模式，外部软件接入）**：Waggle 位于产品 UI 与后端之后；高影响动作由 Waggle 发出业务效果提案与确认事件，由产品 UI 呈现业务确认、由 Product Backend 完成最终确定性写库。
- **Direct Mode（CLI / Desktop / Dev Console 工作台）**：开发者直接通过本地 CLI 或控制台操作受控工作区与任务，审批文件 diff 或命令执行。

---

## 开始使用

### 方式 A：Docker Compose 一键启动（PostgreSQL 16 + Control Plane）

无需本机手动配置数据库，一键在 `8787` 端口拉起完整服务端形态：

```bash
git clone https://github.com/CrewBeeLab/Waggle.git
cd Waggle
ZAI_API_KEY="可选模型密钥" docker compose up --build -d

curl http://127.0.0.1:8787/waggle/v1/health
# 浏览器打开 http://127.0.0.1:8787/waggle/console 即可进入可视化开发者控制台
```

### 方式 B：本地 SQLite 极速开发模式（Node.js `>=24` + `pnpm 11.1.2`）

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

通过 CLI 绑定模型凭证引用并运行首个带 Trace 与权限审计的任务（严禁在代码或配置中硬编码明文密钥）：

```bash
export ZAI_API_KEY="your-key"
node apps/cli/dist/index.js connect zai --env ZAI_API_KEY --base-url https://open.bigmodel.cn/api/coding/paas/v4
node apps/cli/dist/index.js project open . --template desktop-default --server http://127.0.0.1:8787
node apps/cli/dist/index.js run "检查当前项目并总结核心结构。" \
  --package waggle.default-assistant \
  --server http://127.0.0.1:8787 \
  --trace --permission
```

---

## 部署形态与诚实成熟度边界

- **当前已交付基线**：Project-first 受控运行生命周期、PI-backed 真实执行、模型与 Product Provider 隔离、默认拒绝的 `RunPermissionBoundary` + `Tool Proxy` + `Workspace Guard`、确认挂起与恢复、HTTP/SSE 游标重放、SQLite / PostgreSQL 持久化、制品中心、Governed Evidence、CLI / Dev Console 及 `@crewbeelab/waggle-sdk`。
- **演进中能力（不作为当前已完成承诺）**：Control Plane 进程崩溃后的飞行中模型上下文无缝续跑、多 Worker 分布式调度与高可用、跨网络分区的回调 Outbox 投递保证、工作区边界之外的容器级强隔离沙箱、PI 之外的更多 Runtime Adapter 以及 Kubernetes 多租户控制面。详见 [当前实现说明](docs/development/current-implementation.md)。

完整仓库验证门禁：`corepack pnpm check`。

---

## CrewBeeLab 生态与深度工程阅读

- **[CrewBeeLab 官网 (`crewbee.art`)](https://www.crewbee.art)** —— 品牌与产品矩阵总览。
- **[CrewBeeLab/CrewBee](https://github.com/CrewBeeLab/CrewBee)** —— 面向 OpenCode 起步的可复用 AI Agent Team 资产层（将角色、规则、独立审查与验收标准沉淀为可维护团队资产）。
- **[CrewBeeLab/waggle-sdk](https://github.com/CrewBeeLab/waggle-sdk)** —— 公开 TypeScript 客户端 SDK（[npm `@crewbeelab/waggle-sdk`](https://www.npmjs.com/package/@crewbeelab/waggle-sdk)）。
- **`pystone.net` Agent Harness 深度案例复盘**：
  - [如何看待 Agent Harness 的能力（一）：记一次上下文溢出问题的解决过程](https://www.pystone.net/notes/agent-harness-context-overflow-case-study/)（[English](https://www.pystone.net/en/notes/agent-harness-context-overflow-case-study/)）
  - [如何看待 Agent Harness 的能力（二）：前提验证、不确定性处理与人的判断](https://www.pystone.net/notes/agent-harness-context-overflow-retrospective/)（[English](https://www.pystone.net/en/notes/agent-harness-context-overflow-retrospective/)）

## 治理、致谢与开源许可

- 感谢 PI Core（作为当前受控 Adapter 之后的执行基座）与开源 Agent 生态。
- 贡献与品牌边界：[CONTRIBUTING.md](CONTRIBUTING.md) · [GOVERNANCE.md](GOVERNANCE.md) · [TRADEMARKS.md](TRADEMARKS.md)。
- 本仓库源码采用 [Apache License 2.0](LICENSE) 开源许可。
