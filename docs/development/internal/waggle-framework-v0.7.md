# Waggle v0.7.0 内部框架与 Agent Runloop 实现说明

本文面向 Waggle 内部工程理解与后续实现推进，描述当前仓库中的框架结构、模块职责、依赖关系、程序执行流程，以及一次 Agent run 从 session 建立到 LLM/ReAct/tool/事件回传的完整链路。

> 重要状态说明：本文同时描述“目标框架流程”和“当前仓库已实现流程”。Waggle 代码库里仍有大量 `contract_skeleton` 或 plan 类型模块；凡是尚未形成可执行闭环的部分，本文会明确标注为“当前骨架/计划中”。
>
> 最新 Project / Workspace 设计基线见 `docs/development/internal/waggle-project-workspace-v0.3.md`：**Project 对外，Workspace 对内；外部产品不需要理解 workspaceId；MVP 先做受控 Workspace + Tool Proxy + Workspace Guard，不默认 Docker/Kubernetes sandbox。** 本文中旧的 workspaceId / ProductIntegration 主路径描述仅代表当前 v0.7 代码事实或迁移前状态，不再作为目标模型。

## 0. 本文生成与后续完善计划

本文按“调研 -> 写入 -> 复核 -> 补充”的循环方式生成。当前版本已经完成第一轮源码调研和文档落地，后续如果继续深入，可以按以下循环推进：

1. **第二轮调研：workspace / sandbox / filesystem workspace**
   - 深挖当前 `workspaceId` 传播、runtime sandbox path placeholder、`SandboxProfile` resolution 与 runner/sandbox 计划。
   - 输出目标：明确 Workspace 与 Sandbox 的产品语义、session/run 生命周期归属、普通文件系统 workspace 初始实现方案，以及后续接入 process/docker/kubernetes sandbox 的路径。

2. **第三轮调研：context / memory / session history**
   - 深挖 `packages/core/src/context`、`memory`、`sessions`，补齐 context packer 接入设计。
   - 输出目标：将历史对话、产品上下文、tool history、memory refs 如何进入 `RuntimeExecutionInput.contextMessages` 写成可实施设计。

3. **第四轮调研：runner / sandbox / distributed execution**
   - 深挖 `apps/runner`、`packages/core/src/workers`、`packages/core/src/sandbox`、Docker Compose deployment files。
   - 输出目标：将 Control Plane 内执行迁移到 Runner/Sandbox Job 的目标架构写成执行计划。

4. **第五轮调研：streaming / callback / SDK client UX**
   - 深挖 `waggle-sdk/src/events`、ProductIntegration callback、outbox/callback delivery records。
   - 输出目标：设计 SSE/WS/polling fallback、SDK stream helper、CLI/Desktop/Honeydo UI 状态机。

5. **第六轮调研：Model Gateway / provider hardening**
   - 深挖 `packages/runtime-pi/src/pi-model-gateway.ts` 和模型配置。
   - 输出目标：补齐 secret store、product integration credential、quota/cost、fallback 与 provider error taxonomy。

每一轮都应保持本文的基本原则：区分已实现、半实现、contract skeleton，不把目标设计写成当前事实。

## 1. 总览

Waggle 是一个 governed Agent Control Plane / Agent Harness。它不直接成为产品业务后端，也不是无限制的本机自动化 Agent。它的核心职责是：

- 加载和治理产品定义的 `AgentPackage`。
- 将每次 `AgentRun` 绑定到短生命周期 `RunPermissionBoundary`。
- 让 runtime adapter 只负责执行模型 runloop，不拥有产品权限和业务写入权。
- 让所有工具调用通过 `RuntimeToolExecutor` / Tool Proxy 进行权限、schema、idempotency、确认、审计和 trace 处理。
- 将 Agent 执行过程沉淀为可解释、可审计、可回放的 run evidence。

当前代码库最重要的边界是：

```mermaid
flowchart TD
  Client["public SDK / product app / CLI / desktop / honeydo"] --> Api["Control Plane HTTP API"]
  Api --> Core["core services + repositories"]
  Core --> Executor["LocalRunExecutionService / RunnerWorker"]
  Executor --> Runtime["RuntimeAdapter: 当前主要是 PiCoreAdapter"]
  Runtime --> Model["LLM provider / model via Model Gateway"]
  Runtime --> ToolProxy["tool call via RuntimeToolExecutor / Tool Proxy"]
  ToolProxy --> ProductTools["Product Tool Provider / builtin governed tool"]
  ToolProxy --> Evidence["trace / audit / tool call / permission decision evidence"]
  Evidence --> ClientEvents["client 轮询 events / trace 或未来 streaming 通道"]
```

### 1.1 总体框架图

```mermaid
flowchart TB
  Public["Public Integration Layer<br/>@crewbeelab/waggle-sdk<br/>product backend / CLI / desktop / honeydo / console<br/>HTTP API only"]
  Control["Control Plane Layer<br/>Fastify Control Plane<br/>owns session / run / package registry / tool registry / boundary / trace / audit<br/>runtime entry: LocalRunExecutionService"]
  Core["Governance Core Layer<br/>@crewbeelab/waggle-core<br/>RunPermissionBoundary compiler / Permission Guard / RuntimeToolExecutor / repositories"]
  Runtime["Runtime Adapter Layer<br/>@crewbeelab/waggle-runtime-pi<br/>current adapter: PiCoreAdapter<br/>executes LLM loop but cannot bypass Tool Proxy"]
  Product["Product Boundary Layer<br/>Product Backend owns business database / final writes / confirmation / UX<br/>Waggle stores metadata and redacted evidence only"]

  Public --> Control --> Core --> Runtime
  Runtime --> Core
  Core --> Product
```

### 1.2 信任边界图

```mermaid
flowchart LR
  Client["Public Client"] -->|"allowed: HTTP contract calls / SDK typed requests"| Control["Control Plane"]
  Client -. "denied: direct DB writes / direct runtime adapter calls" .-> DeniedClient["blocked"]

  Runtime["Runtime Adapter"] -->|"allowed: RuntimeToolExecutor.execute(input)"| ToolExec["Tool Execution"]
  Runtime -. "denied: direct product API / fs-shell-network builtins" .-> DeniedRuntime["blocked"]

  ToolProxy["Tool Proxy"] -->|"allowed: governed envelope / schema validation / product auth injection"| ProductProvider["Product Tool Provider"]
  ToolProxy -. "denied: raw provider credentials / runner business DB access" .-> DeniedTool["blocked"]

  Control -->|"allowed: metadata / trace / audit / redacted evidence"| Storage["Control Plane Storage"]
  Storage -. "denied: product object ownership / final business writes" .-> DeniedStorage["blocked"]
```

## 2. 仓库与分层结构

工作区包含两个兄弟仓库：

- `waggle/`：Control Plane、core runtime、PI adapter、runner、部署模板和实现文档。
- `waggle-sdk/`：公开 `@crewbeelab/waggle-sdk`，提供产品集成侧 contracts、HTTP client、tool provider helper、event reducer。

依赖约束：

```mermaid
flowchart TD
  Protocol["waggle/packages/protocol<br/>canonical public contracts"]
  Core["waggle/packages/core"]
  RuntimePi["waggle/packages/runtime-pi<br/>only package allowed to import PI packages"]
  ControlPlane["waggle/apps/control-plane"]
  Runner["waggle/apps/runner"]
  SDK["waggle-sdk<br/>consumes protocol artifacts / generated contracts"]

  Core --> Protocol
  RuntimePi --> Core
  RuntimePi --> Protocol
  ControlPlane --> Core
  ControlPlane --> RuntimePi
  Runner --> Core
  SDK --> Protocol
  SDK -. "must not import" .-> Core
```

也就是说：

- `protocol` 是公共契约源。
- `core` 只依赖 `protocol`，不依赖 SDK，不依赖 PI。
- `runtime-pi` 是 PI 依赖隔离层。
- `control-plane` 组合 core 与 runtime-pi。
- `sdk` 面向外部调用者，只通过 HTTP API 与 Control Plane 交互。

## 3. 模块职责

### 3.1 `packages/protocol`: 公共契约源

职责：定义 Waggle 对外和跨模块共享的类型、schema 与协议对象。

关键对象：

- `RunRequest`: 产品或客户端创建 run 的请求。包含 `productId`、`sessionId`、`workspaceId`、`actorUserId`、`input`、`contextPatch`、`model`、`idempotencyKey` 等。
- `AgentSessionRecord`: 一个产品会话绑定的 Agent 会话记录。
- `AgentRunRecord`: 一次执行 turn 的记录。
- `RunPermissionBoundary`: run 级权限边界，包含 allowed/denied/ask tools、confirmation rules、sandbox rules、TTL、policy hash。
- `RuntimeRunInput` / `RuntimeExecutionInput`: runtime adapter 执行 runloop 所需的标准输入。
- `RuntimeToolExecutor`: runtime adapter 能调用的唯一工具执行接口。
- `ToolDefinition`: 工具注册定义，描述 schema、risk、effect、endpoint、confirmation、idempotency。
- `RunTraceEvent` / `RunEvent`: 执行过程证据与产品可见事件。
- `SandboxProfile`: 沙盒隔离策略契约。

实现方案：

- TypeScript interfaces 是主契约。
- JSON Schema / Zod schema 是公共运行时校验和 SDK 生成的基础。
- 不承载业务逻辑，不直接读写存储。

### 3.2 `packages/core`: 治理、编译、仓储与本地执行核心

职责：实现 Waggle 的控制面核心逻辑。

主要子模块：

| 子模块 | 职责 | 当前状态 |
| --- | --- | --- |
| `registry` | AgentPackage Registry、Tool Registry、manifest 校验、版本/eval/release | 已有可执行服务 |
| `product-integration` | ProductIntegration 注册、校验、verify、disable | 已有可执行服务，connectivity 为 deterministic 骨架 |
| `sessions` | AgentSession / AgentRun 创建、状态、session-world、run evidence、boundary repository | 已有可执行主链 |
| `permissions` | RunPermissionBoundary 编译、Permission Guard 决策 | 已有可执行主链 |
| `runtime` | LocalRunExecutionService、RuntimeToolExecutor、runtime adapter contract | 已有本地 run 执行主链 |
| `context` | context packager contract、context section order、OpenCode-like session/project history 进入 runloop 的目标链 | 当前主要是 plan；session metadata/messages 已有但尚未完整接入 runtime input |
| `storage` | repository contracts、memory/sqlite/postgres adapter seams | memory/sqlite/postgres scaffold，repository 语义统一 |
| `workers` | RunnerWorker pool selection、run queue、heartbeat/lease、真实 runloop 执行边界 | 已有本地 execute-next 与 Control Plane-local runloop；完整独立 worker recovery/resume 尚未完成 |
| `sandbox` | Workspace/file-tree guard、SandboxProfile resolution、K8s Job/NetworkPolicy builder plan | MVP 文件树 workspace sandbox/guard 已有基础；process/K8s sandbox lifecycle 仍是后续增强 |

### 3.3 `packages/runtime-pi`: PI runtime adapter

职责：把 Waggle 的 runtime 输入转换为 PI core agent loop 可执行结构，并保证 PI 不绕过 Waggle 治理。

当前核心类是 `PiCoreAdapter`：

- 通过 `EnvironmentPiModelGateway` 解析 model/provider/credentialRef。
- 构建 PI `AgentContext`：systemPrompt、context messages、tools。
- 把当前 user prompt 作为 PI `AgentMessage` 输入。
- 调用 `runAgentLoop()` 执行 ReAct / tool loop。
- 将 PI tool 调用映射回 `RuntimeToolExecutor.execute()`。
- 将 PI events 转成 Waggle `RunTraceEvent` 并写入 `RuntimeEventSink`。

当前已实现真实本地 PI core loop：`PiCoreAdapter.execute()` 会调用 `@earendil-works/pi-agent-core` 并通过 Waggle Tool Proxy 处理工具调用。message bridge、event bridge、session factory 的成熟度差异在本文档中说明，不再通过源码字段表达。

### 3.4 `apps/control-plane`: Control Plane HTTP 与服务组合

职责：Waggle 当前主入口。

实现方案：

- `server.ts` 创建 Fastify app。
- `http-routes.ts` 注册 system/product-integration/package/tool/session/run/worker/explain 路由。
- `services.ts` 组合 storage adapter、core services、`LocalRunExecutionService` 和 `PiCoreAdapter`。
- `contract-fixture-seeding.ts` 启动时载入 sample ProductIntegration、Tool Registry、AgentPackage。

当前实际 run 执行链主要在 Control Plane 内部完成：

```mermaid
flowchart LR
  ExecuteApi["POST /waggle/v1/runs/:runId/execute"] --> Route["AgentRun HTTP route"]
  Route --> LocalExec["LocalRunExecutionService.executeRun()"]
  LocalExec --> Pi["PiCoreAdapter.execute()"]
```

RunnerWorker 的 `execute-next` 也会回到 Control Plane，由 Control Plane 内部 claim queue 并执行。

### 3.5 `apps/runner`: Runner 边界与本地 poller

职责：目标上是独立 runner / sandbox Job 中执行 run 的进程边界。

当前实现：

- `control-plane-runner.ts` 实现本地 poller，循环调用 `POST /waggle/v1/workers/:workerId/execute-next`。
- `main.ts` 启动 poller。
- `run-once.ts`、`run-payload-loader.ts`、`load-run-envelope.ts` 等描述 future run envelope / sandbox runner 计划。

当前边界：runner 不是完整独立执行闭环；实际执行仍由 Control Plane 的 `LocalRunExecutionService` 执行。

### 3.6 `waggle-sdk`: public SDK / client / tool provider helper

职责：产品或客户端集成 Waggle 的公开界面。

主要模块：

- `client`: `createWaggleClient()`，封装 health、compatibility、protocol、productIntegrations、agentPackages、tools、sessions、runs、explain HTTP 调用。
- `contracts`: SDK 侧公开类型。
- `tool-provider`: 帮产品侧实现 Product Tool Provider，解析 `waggle.product_tool_call` envelope，校验 hmac/service token，调用业务工具 handler。
- `events`: `createRunEventReducer()`，帮助客户端消费 run event 流或轮询结果并做状态归并。

当前 SDK client 可调用已有 Control Plane HTTP API；但完整 CLI/Desktop/外部产品 UI 交互 UX 不在当前仓库中实现。Honeydo 等外部产品接入可以验证 Waggle 的 SDK-first 能力，但不应成为 Waggle 仓库自身的阻塞性计划。

## 3.7 模块依赖与调用关系图

### 静态依赖关系

```mermaid
flowchart TD
  SDK["waggle-sdk"]
  SDKContracts["contracts / generated schema descriptors"]
  SDKClient["client HTTP transport"]
  SDKToolProvider["tool-provider helper"]
  SDKEvents["events reducer"]
  ControlPlane["apps/control-plane"]
  Routes["Fastify route handlers"]
  Services["service composition"]
  StorageSelection["storage adapter selection"]
  Core["packages/core"]
  RuntimePi["packages/runtime-pi"]
  Protocol["packages/protocol"]

  SDK --> SDKContracts
  SDK --> SDKClient
  SDK --> SDKToolProvider
  SDK --> SDKEvents
  SDKClient -->|"HTTP only"| ControlPlane
  ControlPlane --> Routes
  ControlPlane --> Services
  ControlPlane --> StorageSelection
  Services --> Core
  Services --> RuntimePi
  Core --> Protocol
  RuntimePi --> Core
  RuntimePi --> Protocol
```

### 运行时调用关系

```mermaid
sequenceDiagram
  participant Client as Client / SDK
  participant Route as Control Plane route
  participant Services as ControlPlaneServices
  participant Core as Core service
  participant Repo as Repository set
  participant Local as LocalRunExecutionService
  participant Pi as PiCoreAdapter
  participant AgentLoop as PI runAgentLoop
  participant Tool as WaggleRuntimeToolExecutor
  participant Product as Product Tool Provider client

  Client->>Route: request
  Route->>Services: dispatch
  Services->>Core: invoke service
  Core->>Repo: read/write facts
  Services->>Local: execute run
  Local->>Pi: execute RuntimeExecutionInput
  Pi->>AgentLoop: run model/tool loop
  AgentLoop->>Tool: governed tool call
  Tool->>Product: product tool envelope
  Tool->>Repo: evidence writes
  Client->>Route: read events / trace / result
```

## 3.8 Storage 与 evidence 关系

Waggle storage 不保存产品业务对象；它保存 harness metadata 和 redacted evidence。

核心 repositories：

| Repository | 主要对象 | 谁写入 | 谁读取 |
| --- | --- | --- | --- |
| `productIntegrations` | ProductIntegration registry records | ProductIntegrationRegistryService / fixture seeding | RuntimeToolExecutor / registry API |
| `agentPackages` | 当前 package manifest | AgentPackageRegistryService / fixture seeding | AgentRunRepositoryService / LocalRunExecutionService |
| `agentPackageVersions` | package versions | AgentPackageRegistryService | package API |
| `toolDefinitions` | ToolDefinition | ToolRegistryService / fixture seeding | LocalRunExecutionService / RuntimeToolExecutor |
| `agentSessions` | AgentSessionRecord | AgentSessionRepositoryService | run creation / session APIs |
| `agentRuns` | AgentRunRecord | AgentRunRepositoryService / LocalRunExecutionService | runtime executor / run APIs |
| `runPermissionBoundaries` | RunPermissionBoundaryStorageRecord | AgentRunRepositoryService | LocalRunExecutionService / evidence API |
| `runQueue` | queued/claimed/running/completed run | AgentRunRepositoryService / LocalRunExecutionService | worker execute-next |
| `workerLeases` | worker claim lease | LocalRunExecutionService | worker APIs |
| `workerHeartbeats` | worker status/capacity | LocalRunExecutionService | worker APIs |
| `toolCalls` | governed tool-call records | RuntimeToolExecutor | run evidence API |
| `permissionDecisions` | allow/ask/deny decisions | RuntimeToolExecutor | run evidence API |
| `traceEvents` | ordered run trace | AgentRunRepositoryService / RuntimeEventSink / RuntimeToolExecutor | events/trace APIs |
| `auditRecords` | responsibility/audit records | AgentRunRepositoryService / RuntimeToolExecutor / RunEvidenceRepositoryService | audit API |
| `idempotencyKeys` | run/tool idempotency records | AgentRunRepositoryService / RuntimeToolExecutor | idempotency checks |

Storage profiles：

- `desktop-local` / `developer-lite`: 默认 SQLite，面向本地单用户或开发。
- `developer-server` / `server`: 默认 PostgreSQL，面向多 worker / server control plane。
- `memory`: 测试或显式 override。

当前 repository contract 统一，业务模块通过 repository interfaces 工作；SQLite/Postgres 是 adapter 层责任。

## 4. 核心对象模型

### 4.1 Workspace

当前没有独立 `Workspace` repository/service。`workspaceId` 是贯穿 ProductIntegration、Session、Run、Boundary、ToolCall 的逻辑作用域字段。

目标含义：

- 表示产品侧的工作空间、租户空间、项目空间或业务资源边界。
- 作为权限、context、tool scope、audit 的关键索引。

当前实现：

- 创建 session 时由调用方传入 `workspaceId`。
- 创建 run 时默认继承 session 的 `workspaceId`，也允许 run request 覆盖。
- RuntimeToolExecutor 会校验 tool call input、run record、RunPermissionBoundary 的 `workspaceId` 一致。

### 4.2 AgentPackage

AgentPackage 是一个可版本化、可 eval、可 release/rollback 的 Agent 能力治理包，可包含一个或多个 package-scoped AgentDefinition。

包含：

- runtime adapter / workerProfile / isolationProfile。
- profile role / mission / instructions。
- toolManifest.allowedTools。
- defaultAgentId / agents[].agentId / runnable / delegation / policyOverlay。
- policy.deniedTools / defaultDecision / confirmation rules。
- memoryScope / session / environment / traceEvents / evals。

AgentPackage 不能携带产品服务凭据，不能自授权，不能使用 `mode/entrypointId/memberId/allowedAgents/allowedModes` 这类第二套路由概念；`agentId` 是统一 AgentDefinition 的 package 内唯一 ID。

### 4.3 AgentSession

AgentSession 是产品 session 绑定的 Agent 上下文容器。

包含：

- `productId`
- `productSessionId`
- `workspaceId`
- `actorUserId`
- `packageRef`
- `environmentId`
- metadata 中的 messages / summary 等当前轻量上下文

当前 `sessionWorld()` 会聚合 session、context、environment、active boundary、available tools、recent trace refs。

### 4.4 AgentRun

AgentRun 是 AgentSession 内的一次执行 turn。

它不是进程，不是 sandbox，不是 package，也不是 ProductIntegration。它记录：

- session/product/workspace/actor/packageRef。
- run status。
- inputRef 和 metadata.input。
- runPermissionBoundaryId。
- environmentId。
- workerId、resultSummary、failure 等执行信息。

### 4.5 RunPermissionBoundary

RunPermissionBoundary 是每次 run 的正式执行边界。

包含：

- run/session/package/product/workspace/actor 绑定。
- allowedTools / deniedTools / askTools。
- confirmationRules / sandboxRules。
- policyHash / compiledAt / expiresAt。

Tool Proxy 每次工具调用都必须校验 boundary。Runtime Adapter 不能修改 boundary。

### 4.6 RuntimeExecutionInput

RuntimeExecutionInput 是 core 交给 runtime adapter 的标准输入。

包含：

- 当前 run/session/package/product/workspace/actor。
- `prompt`：当前 user message。
- `systemPrompt`：由 AgentPackage profile role/mission/instructions 编译。
- `contextMessages`：历史对话与打包上下文。当前实现中仍为空数组，完整 context packer 仍在计划中。
- `allowedTools`：从 RunPermissionBoundary.allowedTools 解析出的 ToolDefinition。
- `runPermissionBoundary`。
- `sandbox` 路径上下文。
- `model`。
- `eventSink`。
- `toolExecutor`。

## 5. 当前可执行主链与目标完整链的差异

| 领域 | 目标完整链 | 当前实现 |
| --- | --- | --- |
| Workspace | 独立 workspace/environment 管理与权限输入 | `workspaceId` 字段级作用域，无独立 service |
| Session | 产品 session 绑定、历史消息、summary、memory refs | session create/read/update/messages/summary/sessionWorld 已实现，metadata 简化存储 |
| Context | 聚合历史对话、产品上下文、memory、tool history，按 token budget 打包 | `context-packager` 仍是 plan；执行输入 `contextMessages` 当前为空 |
| Runtime | RunnerWorker / sandbox / run envelope 执行 | 当前主要由 Control Plane 内 `LocalRunExecutionService` 执行 |
| LLM | Model Gateway 隔离 provider key，支持多 provider/secret store/quota | env credentialRef + local_faux + ZAI/OpenAI-compatible 路径已有；secret_store/product_integration 尚未实现 |
| ReAct/tool | LLM tool call -> Tool Proxy -> provider -> result -> LLM continue | PiCoreAdapter + RuntimeToolExecutor 已形成可执行闭环 |
| Streaming | SSE/WS/webhook/polling 多通道推送给 client | 当前是 trace/events HTTP 读取；真正 SSE/WS streaming 未实现 |
| Product callbacks | terminal/result/business events 回调产品 | callback contract 存在，完整 delivery/outbox 仍未闭环 |

## 6. Agent Runloop 端到端流程

下面按一次用户消息从客户端进入 Waggle 到 Agent 完成 ReAct 循环的顺序描述。每一步都标出目标职责、当前执行模块、当前实现状态。

### 6.0 Runloop 总流程图

```mermaid
flowchart TD
  S1["Client creates AgentSession with workspaceId and packageRef"] --> S2["Client creates AgentRun with one user message"]
  S2 --> S3["AgentRunRepositoryService loads session and AgentPackage"]
  S3 --> S4["compileRunPermissionBoundary creates per-run allowed / denied / ask boundary"]
  S4 --> S5["AgentRunRepositoryService writes run, boundary, queue, trace, audit"]
  S5 --> S6["LocalRunExecutionService claims queue and marks run running"]
  S6 --> S7["LocalRunExecutionService builds RuntimeExecutionInput"]
  S7 --> S8["PiCoreAdapter resolves model through EnvironmentPiModelGateway"]
  S8 --> S9["PiCoreAdapter builds AgentContext with systemPrompt, contextMessages, tools"]
  S9 --> S10["PI runAgentLoop sends prompt and receives assistant / tool events"]
  S10 --> S11["PI AgentTool calls RuntimeToolExecutor.execute for every tool call"]
  S11 --> S12["RuntimeToolExecutor performs scope, permission, schema, idempotency, provider checks"]
  S12 --> S13["RuntimeToolExecutor returns redacted tool result to PI"]
  S13 --> S14["PI continues until assistant response has no toolCall"]
  S14 --> S15["LocalRunExecutionService persists terminal run result and evidence"]
  S15 --> S16["Client reads events, trace, audit, toolCalls, permissionDecisions"]
```

### 6.0.1 状态转换图

```mermaid
stateDiagram-v2
  [*] --> run_created: run.created
  run_created --> session_resolved: run.session_resolved
  session_resolved --> package_loaded: run.package_loaded
  package_loaded --> boundary_compiled: run.permission_boundary_compiled
  boundary_compiled --> context_packed: run.context_packed
  context_packed --> worker_scheduled: run.worker_scheduled
  worker_scheduled --> running: run.started
  running --> runtime_events: pi.agent_start / pi.message_* / pi.tool_execution_*
  runtime_events --> permission_decision: permission.decision.recorded
  permission_decision --> tool_lifecycle: tool.call.started / denied / completed / failed
  tool_lifecycle --> running: continue turn
  tool_lifecycle --> waiting_for_confirmation: artifact.created / run.waiting_for_confirmation
  waiting_for_confirmation --> running: confirmation.recorded
  running --> message_completed: message.completed
  message_completed --> succeeded: run.succeeded
  message_completed --> failed: run.failed
  succeeded --> [*]
  failed --> [*]
```

### 6.1 前置：注册 ProductIntegration、Tool Registry、AgentPackage

在一个产品应用真正创建 session/run 前，Waggle 需要知道三类契约：

1. `ProductIntegration`
   - 描述产品 ID、Product Tool Provider endpoint、callback、context provider、confirmation bridge、data boundary。
   - 当前实现：`ProductIntegrationRegistryService.register/update/verify/disable` 管理 registry record。
   - 校验重点：产品业务数据仍归 Product Backend；产品凭据只在 Tool Proxy / Product Backend 边界可见；业务写入需要 product-owned confirmation。

2. `ToolDefinition`
   - 描述工具名、namespace、input/output schema、riskLevel、effect、timeout、idempotency、confirmationRequired、toolProxyRequired。
   - 当前实现：`ToolRegistryService` 提供 list/get/validate；`validateToolDefinitionForRegistry()` 约束 protected tool、schema、risk、confirmation、idempotency。

3. `AgentPackage`
   - 描述 Agent 的 role/mission/instructions、runtime adapter、worker profile、agents/defaultAgentId、allowed tools、policy、memory scope、environment、trace events、evals。
   - 当前实现：`AgentPackageRegistryService.register/createVersion/validate/eval/release/rollback/deprecate`。
   - `validateAgentPackageManifest()` 会检查 package 不允许 protected tool、必须 default deny、必须包含 protected denied patterns、agentId 唯一/defaultAgentId 有效，且不能使用 `mode/entrypointId/memberId/allowedAgents/allowedModes`。

当前开发默认链路中，`apps/control-plane/src/contract-fixture-seeding.ts` 会从 `config/product-integration.sample.json`、`config/tool-registry.sample.json`、`config/package-registry.sample.json` 载入 fixture。

### 6.2 Step 1: 创建 workspace 作用域

目标完整流程：

```mermaid
flowchart LR
  Product["Product / client"] --> Workspace["create or select workspace"]
  Workspace --> Policy["workspace policy / product context / user delegated scope"]
  Policy --> Session["Waggle session uses workspaceId as permission and context scope"]
```

当前实现：

- 没有独立 workspace 创建 API。
- `workspaceId` 由 session create request 传入。
- 它作为字符串贯穿 session/run/boundary/tool/provider context。

模块职责：

- Product app / SDK client：决定 workspaceId。
- Control Plane parser：要求 `workspaceId` 是非空字符串。
- `AgentSessionRepositoryService.create()`：保存 workspaceId。
- `RuntimeToolExecutor`：工具调用时校验 workspaceId 一致，防止 runtime 或 tool call 伪造作用域。

### 6.3 Step 2: 建立 AgentSession 并绑定 AgentPackage

客户端调用：

```typescript
POST /waggle/v1/sessions
{
  productId,
  productSessionId,
  workspaceId,
  actorUserId,
  packageRef: { id, version },
  metadata?: { messages?: [...] }
}
```

当前执行模块：

```mermaid
flowchart LR
  Route["Agent session HTTP routes"] --> Parse["parseCreateSessionBody()"]
  Parse --> Service["services.sessions.create()"]
  Service --> SessionService["AgentSessionRepositoryService.create()"]
  SessionService --> Repo["repositories.agentSessions.create(record)"]
```

当前结果：

- 创建 `AgentSessionRecord`。
- 记录 `productId`、`productSessionId`、`workspaceId`、`actorUserId`、`packageRef`。
- 如果没有显式 `environmentId`，生成 `env_${sessionId}`。
- session status 为 `active`。

注意：

- 此处只是绑定 package reference，不会复制 package bundle 到 workspace。
- 当前 session messages 主要放在 `metadata.messages` 中，尚未有独立 durable message table 写入链。

### 6.4 Step 3: 用户发送一次 run message

客户端调用：

```typescript
POST /waggle/v1/sessions/:sessionId/runs
{
  input: { type: "message", message: "用户本轮输入" },
  contextPatch?: {...},
  model?: { providerId, model, baseUrl, credentialRef, thinkingLevel },
  idempotencyKey?: "..."
}
```

当前执行模块：

```mermaid
flowchart LR
  Route["Agent run HTTP routes"] --> Parse["parseCreateRunBody(body, sessionIdFromPath)"]
  Parse --> Service["services.runs.create(body)"]
  Service --> Runs["AgentRunRepositoryService.create()"]
```

`AgentRunRepositoryService.create()` 做的工作：

1. 根据 sessionId 读取 `AgentSessionRecord`。
2. 读取 session.packageRef 指向的 `AgentPackageManifest`。
3. 检查 ProductIntegration 不是 disabled。
4. 决定 run 的 `productId/workspaceId/actorUserId`：默认来自 session，run request 可覆盖部分字段。
5. 编译 `RunPermissionBoundary`。
6. 创建 `AgentRunRecord`，初始状态当前为 `worker_scheduled`。
7. 存储 boundary 到 `run_permission_boundaries` repository。
8. 存储 run 到 `agent_runs` repository。
9. 创建 `runQueue` 记录。
10. 写入 run creation trace 1..6 与 permission boundary audit。
11. 处理 create-run idempotency。

初始 trace 顺序：

```mermaid
flowchart TD
  T1["1 run.created"] --> T2["2 run.session_resolved"]
  T2 --> T3["3 run.package_loaded"]
  T3 --> T4["4 run.permission_boundary_compiled"]
  T4 --> T5["5 run.context_packed"]
  T5 --> T6["6 run.worker_scheduled"]
```

当前边界：

- `run.context_packed` trace 已写入，但真正执行输入中的 `contextMessages` 仍为空。
- 这表示 context packing 当前更多是生命周期 evidence 和未来扩展点，而不是完整上下文打包实现。

### 6.5 Step 4: 编译 RunPermissionBoundary

执行模块：

```mermaid
flowchart LR
  Create["AgentRunRepositoryService.create()"] --> Compile["compileRunPermissionBoundary()"]
```

输入来源：

- runId / sessionId / packageId。
- productId / workspaceId / actorUserId。
- AgentPackage manifest。
- package version。
- session.environmentId。
- manifest tools 中 decision 为 `ask` 的工具。
- manifest policy rules 中 requiresHumanConfirmation 的规则。
- policy hash。

输出：

```typescript
RunPermissionBoundary {
  boundaryId,
  runId,
  sessionId,
  packageId,
  productId,
  workspaceId,
  actorUserId,
  packageVersion,
  environmentRef,
  allowedTools,
  deniedTools,
  askTools,
  confirmationRules,
  sandboxRules,
  auditRequired,
  policyHash,
  compiledAt,
  expiresAt
}
```

当前实现特点：

- `allowedTools` 来自 `manifest.toolManifest.allowedTools`。
- `deniedTools` 来自 `manifest.policy.deniedTools`。
- 默认 TTL 为 900 秒。
- `sandboxRules` 默认空数组，当前没有实际消费链。
- boundary 写入 storage record 时附带 toolSchemaHash、packageHash、boundaryHash、verification metadata。

### 6.6 Step 5: 收集上下文与构造 RuntimeExecutionInput

目标完整流程：

```mermaid
flowchart TD
  Resolver["SessionWorldResolver"] --> Messages["session messages"]
  Resolver --> ProductContext["product context refs"]
  Resolver --> Memory["memory refs"]
  Resolver --> ToolHistory["tool call history refs"]
  Resolver --> BusinessEffects["business effect refs"]
  Messages --> Packer["context packer order + token budget"]
  ProductContext --> Packer
  Memory --> Packer
  ToolHistory --> Packer
  BusinessEffects --> Packer
  Packer --> RuntimeContext["RuntimeExecutionInput.contextMessages"]
```

当前实现流程：

```mermaid
flowchart LR
  Execute["LocalRunExecutionService.executeRun()"] --> RuntimeInput["createRuntimeExecutionInput(run)"]
```

`createRuntimeExecutionInput()` 当前做的工作：

1. 读取 `AgentSessionRecord`。
2. 读取 `AgentPackageManifest`。
3. 读取并转换 `RunPermissionBoundary`。
4. 根据 boundary.allowedTools 从 Tool Registry 解析 `ToolDefinition[]`。
5. 提取当前 user prompt：优先 `run.metadata.input.message`，其次 `input.query`，否则使用 `inputRef`。
6. 生成 system prompt：`manifest.profile.role + mission + instructions`。
7. 创建轻量 package bundle：packageId/version/displayName/packageKind/runtime。
8. 生成 sandbox path context：`/waggle/runs/{runId}/workspace` 等。
9. 解析 model selection：run.model 覆盖默认 model；默认来自 Control Plane config。
10. 注入 `RepositoryRuntimeEventSink`。
11. 注入 `WaggleRuntimeToolExecutor`。

当前 `RuntimeExecutionInput` 中：

```typescript
systemPrompt = AgentPackage profile role + mission + instructions
prompt = 当前用户消息
contextMessages = []
allowedTools = boundary.allowedTools 对应的 ToolDefinition[]
runPermissionBoundary = 当前 run boundary
model = run model 或 default model
toolExecutor = WaggleRuntimeToolExecutor
eventSink = RepositoryRuntimeEventSink
```

因此，目标上“agent system prompt + tools + context 含有历史对话与当前 user message”的结构已经在协议和 adapter 输入中存在，但当前真实执行时：

- system prompt 已来自 AgentPackage。
- tools 已来自 Tool Registry + boundary。
- 当前 user message 已作为 prompt。
- 历史对话/context 当前尚未真正打包进 `contextMessages`。

### 6.7 Step 6: 提交给 LLM provider/model

当前执行模块：

```mermaid
flowchart LR
  Execute["LocalRunExecutionService.executeRun()"] --> RuntimeAdapter["runtimeAdapter.execute(runtimeInput)"]
  RuntimeAdapter --> Pi["PiCoreAdapter.execute(input)"]
  Pi --> Gateway["EnvironmentPiModelGateway.resolve(input.model)"]
  Gateway --> AgentLoop["runAgentLoop(...)"]
```

`PiCoreAdapter.execute()` 做的工作：

1. `resolveModelBinding(input)`：通过 Model Gateway 解析模型。
2. 创建 PI `AgentContext`：

```typescript
AgentContext {
  systemPrompt: input.systemPrompt,
  messages: input.contextMessages.map(toPiMessage),
  tools: input.allowedTools.map(createPiTool)
}
```

3. 创建本轮用户 prompt：

```typescript
AgentMessage {
  role: "user",
  content: input.prompt,
  timestamp: Date.now()
}
```

4. 调用 PI core：

```typescript
runAgentLoop([prompt], context, createPiAgentLoopConfig(input, modelBinding), onEvent, abortSignal)
```

Model Gateway 当前能力：

- `providerId = local_faux` 时注册 faux provider，用于 deterministic 本地测试。
- 其他 provider 当前支持 env credentialRef，例如 `ZAI_API_KEY`。
- `credentialRef.kind = secret_store` 或 `product_integration` 当前会报 unsupported。
- `rawProviderKeysAvailableToRunner` 始终为 false。

### 6.8 Step 7: LLM ReAct / tool-call 循环

PI core 的 `runAgentLoop()` 负责模型循环。当模型产生 tool call 时，PI 调用 Waggle 创建的 AgentTool。

当前 `createPiTool()` 为每个 ToolDefinition 构造 PI 工具：

```mermaid
flowchart LR
  PiTool["PI AgentTool.execute(toolCallId, params, signal, onUpdate)"] --> Executor["input.toolExecutor.execute({...scope, params, runPermissionBoundary})"]
  Executor --> Result["toPiToolResult(toolName, RuntimeToolCallResult)"]
```

这意味着：

- PI / LLM 不直接调用产品 API。
- PI / LLM 不直接读写文件、shell、database、network。
- 工具唯一出口是 `RuntimeToolExecutor.execute()`。

`createPiAgentLoopConfig()` 中当前设置：

- `toolExecution: "sequential"`。
- `sessionId: input.sessionId`。
- `getApiKey()` 只对当前 model provider 返回 gateway 解析出的短期 apiKey。
- `shouldStopAfterTurn`：当 assistant message 不再包含 toolCall 时停止。

因此当前 ReAct 循环可抽象为：

```mermaid
flowchart TD
  LLM["LLM receives systemPrompt + contextMessages + user prompt + tool schemas"] --> Decision{"assistant text or toolCall?"}
  Decision -->|"toolCall"| PiTool["Pi AgentTool.execute()"]
  PiTool --> Executor["WaggleRuntimeToolExecutor.execute()"]
  Executor --> ToolResult["RuntimeToolCallResult"]
  ToolResult --> PiMessage["PI toolResult message"]
  PiMessage --> LLM
  Decision -->|"no toolCall"| Final["final assistant text"]
  Final --> Completed["RuntimeExecutionResult.completed"]
```

### 6.9 Step 8: RuntimeToolExecutor / Tool Proxy 处理工具调用

当前执行模块：`packages/core/src/runtime/runtime-tool-executor.ts`。

处理流程：

```mermaid
flowchart TD
  Start["WaggleRuntimeToolExecutor.execute(input)"] --> LoadRun["load run"]
  LoadRun --> Scope["scope mismatch check"]
  Scope --> ToolDef["load ToolDefinition"]
  ToolDef --> Guard["Permission Guard evaluateToolCall()"]
  Guard --> Product["load ProductIntegration"]
  Product --> Namespace["namespace check"]
  Namespace --> Json["input JSON object check"]
  Json --> Schema["input schema validation"]
  Schema --> Idempotency["idempotency check"]
  Idempotency --> Decision["persist permission decision"]
  Decision --> Branch{"ask path or execute path"}
```

#### deny path

发生条件示例：

- run 不存在。
- session/package/workspace/actor 不匹配。
- boundary 过期。
- tool 是 protected family，如 `shell.*`。
- tool 不在 allowedTools。
- toolDefinition 不存在或非法。
- tool input schema 不合法。

结果：

- 写 `toolCalls` status = `denied`。
- 写 `permissionDecisions` decision = `deny`。
- 写 `tool.call.denied` trace。
- 写 audit action = `tool_call.denied`。
- 返回给 runtime：`RuntimeToolCallResult { status: "deny", terminateTurn? }`。

#### ask path

发生条件：Permission Guard 返回 `ask`，例如工具或风险等级需要确认。

结果：

- 写 permission decision。
- 写 tool call record。
- 生成 business effect proposal payload。
- 写 `artifact.created` trace。
- 写 `run.waiting_for_confirmation` trace。
- 写 audit action = `tool_call.ask`。
- 返回 `status: "ask"`，并 `terminateTurn: true`。

#### allow / execute path

流程：

1. 写 `tool.call.started` trace。
2. 调用 Product Tool Provider：

```typescript
ProductToolProviderClient.call({
  productId,
  runId,
  sessionId,
  workspaceId,
  actorUserId,
  toolCallId,
  toolDefinition,
  input,
  idempotencyKey?
})
```

3. 校验 provider output schema。
4. 写 `toolCalls` status = `executed`。
5. 写 `tool.call.completed` trace。
6. 写 audit action = `tool_call.executed`。
7. 写 idempotency completion。
8. 返回 redacted output 给 runtime / LLM。

当前 Product Tool Provider：

- 默认 `DeterministicProductToolProviderClient` 返回 sample 工具的 deterministic output。
- HTTP Product Tool Provider client 已存在，可向 ProductIntegration.toolProvider.baseUrl POST `waggle.product_tool_call` envelope。

### 6.10 Step 9: LLM 结束、run 完成与 evidence 写入

`PiCoreAdapter.execute()` 在 `runAgentLoop()` 返回后：

- 如果最后 assistant message stopReason 是 error，返回 `RuntimeExecutionResult.failed`。
- 否则提取最终 assistant text。
- 汇总 usage。
- 返回 `RuntimeExecutionResult.completed`。

`LocalRunExecutionService.completeRunFromRuntimeResult()` 负责收口：

1. 将 runtime `completed` 映射为 run `succeeded`。
2. 更新 `AgentRunRecord.status/completedAt/resultSummary`。
3. 更新 runQueue 为 completed/failed。
4. release worker lease。
5. 更新 worker heartbeat。
6. 写 `run.succeeded` 或 `run.failed` trace。
7. 写 terminal audit。

最终 run evidence 可以通过以下 API 查询：

```typescript
GET /waggle/v1/runs/:runId
GET /waggle/v1/runs/:runId/events
GET /waggle/v1/runs/:runId/trace
GET /waggle/v1/runs/:runId/audit
GET /waggle/v1/runs/:runId/tool-calls
GET /waggle/v1/runs/:runId/permission-decisions
GET /waggle/v1/runs/:runId/run-permission-boundary
GET /waggle/v1/runs/:runId/permissions
```

### 6.11 Step 10: 消息以 stream 方式发送给 client

目标完整流程：

```mermaid
flowchart LR
  Sink["RuntimeEventSink.emit(message / tool / run events)"] --> Store["durable trace / event store"]
  Store --> Fanout["product callback / SSE / websocket / polling fanout"]
  Fanout --> Client["SDK CLI / desktop client / honeydo receives ordered stream"]
  Client --> Reducer["client reducer updates UI state"]
```

当前实现边界：

- runtime 内部已经通过 `RuntimeEventSink.emit()` 持久化 PI events / message events 到 traceEvents。
- Control Plane 提供 `GET /runs/:runId/events` 和 `GET /runs/:runId/trace` 读取接口。
- SDK 有 `runs.events(runId)` HTTP client 和 `createRunEventReducer()`。
- 当前没有看到已实现的 SSE、WebSocket 或真正 push streaming route。

因此当前客户端集成方式是：

```mermaid
flowchart TD
  Client["SDK client / CLI / desktop / honeydo"] --> Session["create session"]
  Session --> Run["create run"]
  Run --> Execute["execute run or worker execute-next"]
  Execute --> Poll["poll runs.events / runs.trace / runs.get"]
  Poll --> UI["use event reducer or local state machine update UI"]
```

目标上的 streaming fanout、callback delivery、outbox、webhook/SSE 仍是后续实现方向。

## 7. Control Plane API 视角的完整交互脚本

下面给出一个产品应用或 SDK client 视角的完整调用序列。

### 7.1 注册或准备契约

```typescript
POST /waggle/v1/product-integrations
POST /waggle/v1/product-integrations/:productId/verify
GET  /waggle/v1/tools
POST /waggle/v1/tools/validate
POST /waggle/v1/packages
POST /waggle/v1/packages/:packageId/versions/:version/validate
POST /waggle/v1/packages/:packageId/versions/:version/eval
POST /waggle/v1/packages/:packageId/versions/:version/release
```

开发默认情况下，fixture seeding 已经提供 sample product integration、sample tools、sample package。

### 7.2 建立会话

```typescript
POST /waggle/v1/sessions
```

模块链路：

```mermaid
flowchart LR
  SDK["SDK createWaggleClient().sessions.create()"] --> Route["Fastify route registerAgentSessionHttpRoutes"]
  Route --> Parse["parseCreateSessionBody"]
  Parse --> Service["AgentSessionRepositoryService.create"]
  Service --> Repo["repositories.agentSessions.create"]
```

会话建立后，client 可以读取：

```typescript
GET /waggle/v1/sessions/:sessionId
GET /waggle/v1/sessions/:sessionId/messages
GET /waggle/v1/sessions/:sessionId/summary
GET /waggle/v1/sessions/:sessionId/environment
GET /waggle/v1/sessions/:sessionId/session-world
```

### 7.3 发送一次用户消息并创建 run

```typescript
POST /waggle/v1/sessions/:sessionId/runs
```

模块链路：

```mermaid
flowchart TD
  SDK["SDK runs.create()"] --> Route["Fastify route registerAgentRunHttpRoutes"]
  Route --> Parse["parseCreateRunBody"]
  Parse --> Service["AgentRunRepositoryService.create"]
  Service --> Boundary["compileRunPermissionBoundary"]
  Boundary --> BoundaryRepo["runPermissionBoundaries.create"]
  BoundaryRepo --> RunsRepo["agentRuns.create"]
  RunsRepo --> Queue["runQueue.create"]
  Queue --> Trace["traceEvents.create x 6"]
  Trace --> Audit["auditRecords.create"]
```

返回的 run 已经具备：

- `runPermissionBoundaryId`
- `environmentId`
- `status = worker_scheduled`
- queued execution record

### 7.4 执行 run

当前有两条 API 路径：

#### 直接执行单个 run

```typescript
POST /waggle/v1/runs/:runId/execute
```

这条路径常用于本地/开发/显式测试。它直接调用 `LocalRunExecutionService.executeRun()`。

#### RunnerWorker 拉取下一个 run

```typescript
POST /waggle/v1/workers/:workerId/execute-next
```

这条路径由 `apps/runner` 的 poller 调用。注意当前 poller 只是触发 Control Plane 内部执行，而不是把完整 run envelope 下载到 runner 进程本地执行。

执行模块链路：

```mermaid
flowchart TD
  Execute["LocalRunExecutionService.executeRun"] --> Claim["claimRun"]
  Claim --> AgentRunsGet["agentRuns.get"]
  Claim --> RunQueueRead["runQueue get / list"]
  Claim --> Lease["workerLeases.create"]
  Claim --> Heartbeat["workerHeartbeats.upsert"]
  Claim --> QueueClaimed["runQueue.status = claimed"]
  QueueClaimed --> Running["markRunRunning"]
  Running --> AgentStatus["agentRuns.status = running"]
  Running --> QueueRunning["runQueue.status = running"]
  Running --> Trace["trace run.started"]
  Running --> Audit["audit run.started"]
  Running --> RuntimeInput["createRuntimeExecutionInput"]
  RuntimeInput --> Adapter["runtimeAdapter.execute"]
  Adapter --> Complete["completeRunFromRuntimeResult"]
```

### 7.5 客户端观察执行过程

当前可用方式：

```typescript
GET /waggle/v1/runs/:runId
GET /waggle/v1/runs/:runId/events
GET /waggle/v1/runs/:runId/trace
GET /waggle/v1/runs/:runId/tool-calls
GET /waggle/v1/runs/:runId/permission-decisions
GET /waggle/v1/runs/:runId/audit
```

SDK 对应：

```typescript
client.runs.get(runId)
client.runs.events(runId)
client.runs.trace(runId)
client.runs.toolCalls(runId)
client.runs.permissionDecisions(runId)
client.runs.audit(runId)
```

当前 `waggle-sdk/src/events` 提供 reducer，可以将事件按 runId、sequence 去重归并，更新 completed/failed 状态。它适合用于 CLI/Desktop/Honeydo 这类 client 的 UI 状态层。

## 8. ReAct 循环中的模块责任分解

### 8.1 LLM 输入由谁负责

| 输入部分 | 来源 | 当前负责模块 | 当前状态 |
| --- | --- | --- | --- |
| system prompt | AgentPackage profile role/mission/instructions | `LocalRunExecutionService.createSystemPrompt()` | 已实现 |
| tools | RunPermissionBoundary.allowedTools + Tool Registry | `LocalRunExecutionService.resolveAllowedTools()` | 已实现 |
| current user message | run.metadata.input.message/query/inputRef | `extractRunPrompt()` | 已实现 |
| historical messages | AgentSession metadata messages / future message store | `context-packager` / `sessionWorld` | 部分骨架，未接入 runtime input |
| product context | Product Context Provider / contextPatch | future context packer | 骨架 |
| memory | memory records/proposals | memory plane / context packer | 骨架 |
| tool history | toolCalls/trace refs | context packer | 骨架 |

### 8.2 LLM 执行由谁负责

| 步骤 | 模块 | 说明 |
| --- | --- | --- |
| model selection | `LocalRunExecutionService.resolveRuntimeModelSelection()` | run.model 覆盖 default model |
| credential resolving | `EnvironmentPiModelGateway.resolve()` | 当前支持 env credentialRef |
| PI context creation | `PiCoreAdapter.execute()` | 创建 AgentContext/system/messages/tools |
| runloop | `@earendil-works/pi-agent-core` `runAgentLoop()` | 执行模型与工具循环 |
| event capture | `PiCoreAdapter` onEvent callback | 转成 `pi.*` trace event 写 sink |
| final text extraction | `extractFinalAssistantText()` | 从 PI messages 中取最后 assistant text |
| usage summary | `summarizeUsage()` | 汇总 assistant usage 字段 |

### 8.3 工具调用由谁负责

| 步骤 | 模块 | 说明 |
| --- | --- | --- |
| PI tool wrapper | `createPiTool()` | 每个 ToolDefinition 变成 PI AgentTool |
| scope check | `findRuntimeToolCallScopeMismatches()` | 校验 run/session/package/workspace/actor/boundary 一致 |
| permission decision | `evaluateToolCall()` | default deny、protected tool deny、boundary allow/ask/deny |
| product namespace | `isToolAllowedByProductIntegration()` | 工具必须属于 ProductIntegration allowed namespaces |
| schema validation | `validateJsonSchema()` | 输入和输出 schema 均校验 |
| idempotency | `checkIdempotency()` | write/destructive/system/direct business write 等需要 key |
| provider call | `ProductToolProviderClient.call()` | 默认 deterministic，也支持 HTTP client |
| redaction | `redactJsonObject()` | sensitive key/string redaction |
| evidence | `persistToolCall` / `persistPermissionDecision` / `appendTraceEvent` / `persistAudit` | 持久化工具链证据 |

### 8.4 事件与流式输出由谁负责

| 事件来源 | 当前模块 | 当前输出 |
| --- | --- | --- |
| run creation lifecycle | `AgentRunRepositoryService.persistRunCreationEvidence()` | trace 1..6 + audit |
| run started/completed | `LocalRunExecutionService` | `run.started` / `run.succeeded` / `run.failed` trace + audit |
| PI runtime events | `PiCoreAdapter` + `RepositoryRuntimeEventSink` | `pi.*` trace events |
| tool lifecycle | `RuntimeToolExecutor` | permission/tool/artifact/confirmation trace + audit |
| client API | `RunEvidenceRepositoryService` + run HTTP routes | events/trace/audit/tool-calls/permission-decisions readers |
| SDK state | `createRunEventReducer()` | client-side state reducer |

当前“stream”是数据模型和 runtime sink 已存在，HTTP 层以 read/poll API 暴露；SSE/WS/push fanout 尚未实现。

## 9. Workspace 与 Sandbox 设计专项

本节是第二轮专项调研后的补充，用于把当前 `workspaceId` 事实、OpenCode-like filesystem workspace 目标、run scratch、sandbox isolation 之间的关系说清楚。核心结论是：**Workspace 是 Agent 操作的项目/上下文世界；Sandbox 是执行隔离边界；二者相关但不等价。**

### 9.1 当前实现事实

当前仓库还没有独立 `WorkspaceRecord`、workspace repository 或 workspace lifecycle service。已经实现的是一个贯穿多对象的逻辑作用域字段：

```mermaid
flowchart TD
  Session["AgentSessionRepositoryService.create()<br/>persists workspaceId from create-session request"] --> Run["AgentRunRepositoryService.create()<br/>inherits session.workspaceId unless run request overrides it"]
  Run --> Boundary["compileRunPermissionBoundary()<br/>binds workspaceId into per-run RunPermissionBoundary"]
  Boundary --> ToolProxy["WaggleRuntimeToolExecutor.execute()<br/>rejects mismatched workspace scope"]
  Boundary --> RuntimeInput["LocalRunExecutionService.createRuntimeExecutionInput()<br/>passes workspaceId to runtime adapter"]
```

这意味着当前 `workspaceId` 已经是权限、审计、tool-call scope 的重要索引，但它还不是一个真实文件系统目录，也没有 checkout、mount、path policy、lifecycle cleanup 或 quota 管理。

`LocalRunExecutionService.createRuntimeExecutionInput()` 当前还会构造一组 sandbox path placeholder：

```mermaid
flowchart TD
  RunRoot["runRoot<br/>/waggle/runs/{runId}<br/>filesystem: ephemeral_readonly_root"]
  RunRoot --> Cwd["cwd<br/>/waggle/runs/{runId}/workspace"]
  RunRoot --> AgentDir["agentDir<br/>/waggle/runs/{runId}/agent"]
  RunRoot --> Scratch["scratchDir<br/>/waggle/runs/{runId}/scratch"]
  RunRoot --> PackageDir["packageDir<br/>/waggle/runs/{runId}/package"]
  RunRoot --> ContextDir["contextDir<br/>/waggle/runs/{runId}/context"]
```

这些路径目前是 runtime contract shape，不代表 Control Plane 已经在宿主机或容器中创建了这些目录。当前也没有把产品项目 checkout 到 `cwd` 的实现。

### 9.2 推荐语义：session-level workspace + run-level scratch

如果要接近 OpenCode 风格的 workspace，Waggle 应把 workspace 视为一个可持续的项目根目录，而不是每次 run 都重新定义一份世界。推荐模型是：

```typescript
type WorkspaceLifecycle = "session" | "persistent" | "ephemeral";
type WorkspaceAccessMode = "readonly" | "readwrite";

interface WorkspaceRecord {
  readonly workspaceId: string;
  readonly productId: string;
  readonly ownerActorUserId?: string;
  readonly rootPath: string;
  readonly displayName?: string;
  readonly lifecycle: WorkspaceLifecycle;
  readonly accessMode: WorkspaceAccessMode;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly metadata?: Record<string, unknown>;
}

interface RunWorkspaceView {
  readonly workspaceId: string;
  readonly rootPath: string;
  readonly cwd: string;
  readonly scratchDir: string;
  readonly contextDir: string;
  readonly overlayMode: "none" | "copy_on_write" | "snapshot";
}
```

推荐归属：

```mermaid
flowchart LR
  AgentSession["AgentSession<br/>owns or references durable project workspace"] --> AgentRun["AgentRun<br/>gets short-lived scratchDir and permission boundary"]
  AgentRun --> SandboxInstance["SandboxInstance<br/>mounts / copies / maps session workspace and run scratch"]
  AgentRun --> ToolProxy["ToolProxy<br/>enforces governed fs / shell operations"]
```

为什么不是每个 run 一个全新 workspace：

- 多轮 AgentSession 需要共享项目文件、用户上下文、工具产生的中间结果和编辑状态。
- 每 run 重新创建 workspace 会让对话式 coding/debug 工作流丢失连续性，也会让 context packer 与 evidence 难以解释“当前项目状态”。
- run 级隔离应由 `RunPermissionBoundary`、scratch/overlay、tool policy 和 sandbox policy 承担，而不是把 workspace 语义降级为一次性临时目录。

因此更合理的关系是：

```mermaid
flowchart TD
  AgentSession["AgentSession"] --> Workspace["WorkspaceRecord<br/>rootPath / lifecycle / accessMode"]
  Workspace --> AgentRun["AgentRun<br/>runPermissionBoundary / runScratch / contextPack"]
  AgentRun --> RuntimeInput["RuntimeExecutionInput<br/>workspaceId / sandbox.cwd / sandbox.scratchDir"]
  RuntimeInput --> Sandbox["SandboxInstance<br/>optional isolation that mounts or copies workspace view"]
```

### 9.3 Workspace 与 Sandbox 的边界

Workspace 与 Sandbox 的区别必须稳定，否则后续 runner、filesystem tools、shell tools、审计和安全策略会混在一起。

```mermaid
flowchart LR
  Workspace["Workspace<br/>Agent-visible project world and context root<br/>examples: repository checkout / task files / generated artifacts / session notes<br/>lifecycle: usually session-level or persistent<br/>governed by: product scope / workspace access policy / Tool Proxy filesystem rules"]
  Sandbox["Sandbox<br/>execution isolation boundary for model / tool / runner process<br/>examples: process isolation / container / Kubernetes Job / NetworkPolicy / readonly root filesystem<br/>lifecycle: usually run-level or high-risk session-level<br/>governed by: SandboxProfile / RunPermissionBoundary / worker profile / deployment security policy"]
  Workspace -. "mounted / copied / mapped into" .-> Sandbox
```

当前 `resolveSandboxProfile()` 已表达 sandbox selection 规则，`sandboxSecurityDefaults` 已表达 fail-closed 默认值；K8s Job builder 和 NetworkPolicy builder 仍是 `contract_skeleton`，未形成 per-run Job/Pod lifecycle。因此文档和实现都不应宣称“每个 run 已经在 sandbox 中执行”。

### 9.4 普通文件系统 workspace 的初始实现建议

如果 process/docker/kubernetes sandbox 暂时成本较高，可以先实现一个普通文件系统 workspace，仍然保持治理边界：runtime adapter 不直接拿任意文件系统权限，文件/命令能力只通过受控 tools 暴露。

第一切片建议：

```mermaid
flowchart TD
  W1["Add WorkspaceRecord and WorkspaceRepository contracts"] --> W2["Add WorkspaceService.createOrResolveSessionWorkspace(session input)"]
  W2 --> W3["Store workspaceId on AgentSession, then resolve it to rootPath before runtime execution"]
  W3 --> W4["Create real session-level rootPath under configured workspace base directory"]
  W4 --> W5["Create per-run scratchDir / contextDir under configured run base directory"]
  W5 --> W6["Pass normalized workspace view into RuntimeExecutionInput.sandbox"]
  W6 --> W7["Add governed fs.* tools with path allowlist / mode / redaction / trace / audit"]
  W7 --> W8["Keep shell.* denied by default unless a future coding package explicitly enables governed shell"]
```

建议目录布局：

```typescript
const localWorkspaceLayout = {
  workspaceBaseDir: "{waggleDataDir}/workspaces/{workspaceId}",
  workspaceRoot: "{workspaceBaseDir}/root",
  workspaceState: "{workspaceBaseDir}/.waggle/state",
  runBaseDir: "{waggleDataDir}/runs/{runId}",
  runScratch: "{runBaseDir}/scratch",
  runContext: "{runBaseDir}/context",
  runPackage: "{runBaseDir}/package",
} as const;
```

第一切片不需要把 sandbox 做成容器，但需要做到：

- 所有 workspace path 都必须经过 canonicalization，拒绝逃逸 rootPath 的相对路径、symlink escape 和 platform-specific trick。
- `WorkspaceRecord.accessMode = "readonly"` 时，fs write/edit/delete 工具必须 fail closed。
- shell 能力继续默认禁止；如果后续引入 coding workspace package，应把 shell 作为高风险 governed tool，不允许 runtime adapter 直接 spawn。
- evidence 至少记录 tool name、normalized path、read/write intent、redacted diff summary、workspaceId、runId、boundaryId。

### 9.5 后续 sandbox 接入方式

当真实 sandbox 可用时，不应重写 workspace 语义，而是把 `RunWorkspaceView` 映射到 sandbox：

```mermaid
flowchart TD
  RunWorkspaceView["RunWorkspaceView"] --> Process["process<br/>local child process with governed cwd and tool-only capabilities"]
  RunWorkspaceView --> Docker["docker<br/>mount workspaceRoot and runScratch; deny docker socket and host credentials"]
  RunWorkspaceView --> Kubernetes["kubernetes<br/>create Job / Pod from SandboxProfile; mount snapshot / PVC; attach NetworkPolicy; readonly root"]
  RunWorkspaceView --> RemoteRunner["remoteRunner<br/>signed RunEnvelope; no direct Control Plane DB access"]
```

Sandbox 生命周期建议：

```mermaid
flowchart LR
  LowRisk["lowRiskProductToolRun"] --> LowRiskPolicy["no separate sandbox; Tool Proxy governs product calls"]
  Coding["codingWorkspaceRun"] --> CodingPolicy["session workspace plus per-run scratch; optional process / container isolation"]
  HighRisk["highRiskRun"] --> HighRiskPolicy["per-run sandbox instance with strict network and readonly root"]
  Eval["evalRun"] --> EvalPolicy["per-run sandbox or clean snapshot for reproducibility"]
```

### 9.6 Windows/Linux 路径与跨平台约束

当前 placeholder path 使用 Linux-style `/waggle/runs/...`，适合作为 container/sandbox 内路径，不应直接等同于 Windows host path。建议明确两层路径：

```typescript
interface WorkspacePathMapping {
  readonly hostRootPath: string;
  readonly sandboxRootPath: string;
  readonly hostScratchPath: string;
  readonly sandboxScratchPath: string;
  readonly pathStyle: "windows" | "posix";
}
```

实现规则：

- Control Plane storage 保存 host path 与 sandbox path 的显式 mapping，不靠字符串替换猜测。
- Runtime adapter 看到的是 sandbox view；Tool Proxy 执行本地 fs tool 时使用 host canonical path。
- trace/audit 中记录 normalized logical path，必要时附带 redacted host path hash，避免泄露宿主机目录结构。
- Windows junction、drive letter、UNC path、case-insensitive collision 与 symlink 都要纳入 path escape 测试。

### 9.7 对现有实现顺序的影响

Workspace 专项会改变推荐实现顺序：在完整 runner/sandbox 之前，应该先补一个最小 workspace service，因为 context、filesystem tools、runner envelope、sandbox mount 都需要稳定的 workspace 语义。

```mermaid
flowchart TD
  O1["WorkspaceRecord + WorkspaceService + repository"] --> O2["session-level workspace resolution and lifecycle"]
  O2 --> O3["per-run scratch / context directories"]
  O3 --> O4["governed fs tools through RuntimeToolExecutor"]
  O4 --> O5["context packer reads from workspace / session state only through governed access"]
  O5 --> O6["runner envelope carries RunWorkspaceView instead of ad-hoc path strings"]
  O6 --> O7["sandbox backend mounts or materializes RunWorkspaceView"]
```

## 10. 当前实现的关键缺口

### 10.1 OpenCode-like context history 尚未完整接入 runloop

已有：

- `ContextPackInput` / `PackedContext` / `ContextPackager` contract。
- context section order。
- session metadata messages 与 sessionWorld。
- AgentSession messages/summary routes、trace/events/tool-call records、memory proposal records。

缺口：

- 没有在 `LocalRunExecutionService.createRuntimeExecutionInput()` 调用 context packer。
- `contextMessages` 当前固定为空，尚未把 user messages、assistant messages、tool calls/results、summaries、compaction 结果和 project/session resume 输入按 OpenCode-like 历史模型组装进 runloop。
- 没有 product context provider 调用链。
- 没有 memory records/tool history/business effects 进入 model context 的可执行链。这里的 MVP Memory 首先指完整 project/session 过程记录与恢复；长期记忆写入仍应走 proposal-only 治理路径。

### 10.2 Real runloop worker 尚未达到 OpenCode-like 成熟度

已有：

- `apps/runner` poller 调用 Control Plane `execute-next`。
- `PiCoreAdapter.execute()` 已真实调用 PI core runloop。
- run queue、worker heartbeat/lease records、worker execute-next API。
- Workspace Guard 与 `workspace.*` 工具为文件树 workspace sandbox 提供 MVP 基础。

缺口：

- 当前 `/workers/:workerId/execute-next` 仍让 Control Plane 内部执行 run，独立 runner 下载 prepared RunEnvelope 并本地执行的闭环尚未完成。
- worker 成熟度应按真实 runloop 能否持续执行、stream、cancel、timeout、recover/resume、保持 Tool Proxy 边界来判断，而不只是 registry/heartbeat 是否存在。
- process/docker/K8s sandbox lifecycle 仍未完成；但这不是文件树 workspace MVP 的前置阻塞，完整容器/Pod 隔离应作为高风险场景增强。

### 10.3 SSE streaming / callback fanout 尚未实现生产闭环

已有：

- traceEvents repository。
- events/trace HTTP readers。
- SDK event reducer。

缺口：

- 没有 SSE route 与基于 sequence 的断线恢复/reconnect 语义。
- 没有 outbox/callback delivery 完整执行链、retry、dead-letter 和 terminal-result callback。
- ProductIntegration.callback contract 尚未成为 terminal fanout 的可执行实现，product-visible 与 internal event 的分层 enforcement 仍需补齐。

### 10.4 Model Gateway 仍是第一切片

已有：

- default ZAI / GLM config。
- env credentialRef。
- local_faux provider。
- OpenAI-compatible model construction。

缺口：

- secret store credential resolver。
- product integration credential resolver。
- quota/cost accounting。
- provider error taxonomy 和 production SLO。

## 11. 推荐后续实现顺序

如果要把目标 runloop 完整产品化，建议按以下顺序推进：

1. **OpenCode-like session/project context history 第一切片**
   - 将 user messages、assistant messages、tool calls/results、summaries、compaction 与 project/session resume 输入纳入可查询、可重放、可进入 runloop 的历史模型。
   - 明确 Memory 在 MVP 中首先是 project/session 过程记录；长期记忆写入继续走 proposal-only 治理。

2. **Context packer 接入 runtime input**
   - 将 session/project history、contextPatch、product context refs、memory records、tool history 组装为 `contextMessages`。
   - 明确 token budget、redaction、UI-only/LLM-visible 分层。

3. **SSE stream fanout 与 callback delivery**
   - 在 traceEvents 之上增加 SSE endpoint、sequence resume、reconnect 与 polling fallback。
   - SDK 增加 stream helper，并实现 durable callback/outbox delivery、retry、dead-letter、terminal-result callback。

4. **OpenCode-like real runloop worker**
   - Control Plane 准备 signed RunEnvelope。
   - Runner 拉取 envelope、本地构造 runtime input、执行 adapter、回传 event/tool requests，并覆盖 cancel/timeout/recover/resume。
   - Runner 不拿 DB credential。

5. **Tool Proxy 网络部署硬化**
   - 把 RuntimeToolExecutor 从本地 class 进一步明确为 Control Plane / Tool Proxy 服务边界。
   - 完成 Product Tool Provider auth、retry、timeout、mTLS/HMAC/service token 配置。

6. **Sandbox/K8s job lifecycle（高风险增强）**
   - 在已有文件树 workspace sandbox/guard 基础上，将 SandboxProfile resolution 接入 scheduler。
   - 对高风险 run/eval 动态创建 Job/Pod，并绑定 NetworkPolicy、securityContext、TTL。

7. **Model Gateway production hardening**
   - secret store / product integration credential resolver。
   - quota、cost、fallback、provider error 分类。

8. **Callback/outbox delivery**
   - terminal run result、business proposal、confirmation result、tool outcome 通过 durable outbox 发送给 Product Backend。

## 12. 真实代码行为说明

本节不再用“路径 + 行号”作为引用主体，而是按真实代码符号说明它们在框架里的行为。需要定位源码时，可用这些符号名在仓库内搜索。

### 12.1 Protocol contracts

- `RunRequest` 定义产品或 client 创建 run 所需的最小请求：产品、session、workspace、actor、input、contextPatch、model、callback、idempotency。
- `AgentSessionRecord` 定义 session 事实：产品会话、workspace、actor、packageRef、environmentId、metadata。
- `AgentRunRecord` 定义一次 turn 的事实：session/product/workspace/actor/packageRef/status/inputRef/runPermissionBoundaryId/worker/result。
- `RunPermissionBoundary` 定义 run 级执行边界：身份绑定、tool allow/deny/ask、confirmation、sandbox、TTL、policy hash。
- `RuntimeRunInput` / `RuntimeExecutionInput` 定义 core 交给 runtime adapter 的完整执行输入：prompt、systemPrompt、contextMessages、tools、boundary、model、eventSink、toolExecutor。
- `RuntimeToolExecutor` 定义 runtime adapter 唯一可以调用的工具出口。
- `RunTraceEvent` 定义内部 evidence event；`RunEvent` 定义产品/客户端可见 event envelope。
- `AgentPackageManifest` 定义 Agent 能力包：runtime、profile、toolManifest、policy、memoryScope、session、environment、traceEvents、evals。

### 12.2 Core services and pure functions

- `AgentPackageRegistryService.register()` 将 AgentPackage author source 或 manifest 解析为版本记录，校验后写入 package repositories。
- `validateAgentPackageManifest()` 检查 package 不能允许 protected tools，必须 default deny，必须包含 protected denied patterns，并拒绝 mode/agentId 设计。
- `ToolRegistryService.validateDefinition()` 与 `validateToolDefinitionForRegistry()` 校验工具 schema、risk、effect、timeout、idempotency、confirmation、Tool Proxy 要求。
- `matchToolPattern()` 和 `isProtectedTool()` 负责通配符工具名匹配与 protected tool family 判定。
- `ProductIntegrationRegistryService.register()` / `verify()` / `disable()` 管理产品集成契约和状态。
- `validateProductIntegrationManifest()` 保证产品数据边界、工具 namespace、callback、confirmation bridge 和凭据可见性符合治理要求。
- `AgentSessionRepositoryService.create()` 创建 session fact，并保存 workspace、actor、packageRef、environmentId。
- `AgentSessionRepositoryService.sessionWorld()` 聚合 session、messages、summary、active boundary、available tools、recent trace refs。
- `AgentRunRepositoryService.create()` 是 run 创建主链：读取 session/package、检查 product integration、编译 boundary、创建 run、创建 queue、写 trace/audit、记录 idempotency。
- `compileRunPermissionBoundary()` 从 AgentPackage policy/tool manifest 编译 run 级 allowed/denied/ask tools、confirmation rules、TTL 和 policy hash。
- `storageRecordToRunPermissionBoundary()` 将持久化 boundary record 转换回 runtime 可用的 `RunPermissionBoundary`。
- `RunEvidenceRepositoryService` 提供 trace/audit/toolCalls/permissionDecisions/permission view/confirmation record 的读取与写入接口。
- `evaluateToolCall()` 是 Permission Guard 核心：校验 toolName、boundary、过期、package/session/workspace、protected family、allow/deny/ask、高风险确认。
- `LocalRunExecutionService.executeRun()` 是当前本地可执行 run 主链：claim queue、mark running、构造 runtime input、调用 runtime adapter、terminal 收口。
- `LocalRunExecutionService.createRuntimeExecutionInput()` 构造传给 runtime 的 prompt、systemPrompt、allowedTools、boundary、sandbox path、model、eventSink、toolExecutor。
- `WaggleRuntimeToolExecutor.execute()` 是 Tool Proxy 主链：scope check、Permission Guard、ProductIntegration namespace、schema、idempotency、provider call、redaction、trace/audit。
- `validateJsonSchema()` 校验工具输入和输出 JSON schema。
- `toolDefinitionRequiresIdempotency()` 决定工具是否必须提供 idempotency key。
- `redactJsonObject()` 对敏感字段和敏感字符串做 redaction。
- `createBusinessEffectProposalPayload()` 为 ask/confirmation 路径生成 business effect proposal。
- `createRepositorySetWithFactory()` 定义所有 repositories 的统一 key 和对象集合。
- `storageProfileFor()` 与 `capabilitiesForStorageDriver()` 描述 desktop-local/developer/server storage 能力差异。
- `selectWorkerPool()` 表达 worker pool selection 规则，但当前不是完整 scheduler 实现。
- `resolveSandboxProfile()` 表达 sandbox profile selection 规则，但当前未接入真实 Job/Pod 创建。

### 12.3 Runtime PI adapter

- `PiCoreAdapter.execute()` 是当前真实 PI core runloop：解析 model、创建 AgentContext、创建用户 prompt、调用 `runAgentLoop()`、提取 final text、返回 runtime result。
- `PiCoreAdapter.resolveModelBinding()` 通过 Model Gateway 解析 local_faux 或真实 provider model binding。
- `createPiAgentLoopConfig()` 设定 PI runloop 的 model、sessionId、toolExecution、getApiKey、shouldStopAfterTurn。
- `createPiTool()` 将 Waggle ToolDefinition 包装为 PI AgentTool，并将每次工具调用转发给 `RuntimeToolExecutor.execute()`。
- `toWaggleTraceEvent()` 将 PI agent/tool/message event 转为 Waggle trace event。
- `EnvironmentPiModelGateway.resolve()` 支持 local_faux 和 env credentialRef provider；对 unsupported credential kind fail closed。
- `createOpenAICompatibleModel()` 将 Waggle model selection 转成 PI 可用的 OpenAI-compatible model 描述。
- `piAdapterSecurityConfig` 明确禁用 PI builtin tools、extension discovery、skill discovery、prompt discovery，并要求 Model Gateway / Tool Proxy only。
- `toPiAgentTool()` / `createPiCustomToolPlan()` 表达 PI tool bridge 的目标 shape。
- `createPiMessageBridgePlan()` 表达 context messages 到 PI messages 的目标转换计划。
- `mapPiEventToWaggle()` 表达 PI event 到 Waggle event type 的目标映射。

### 12.4 Control Plane and Runner apps

- `createControlPlaneApp()` 创建 Fastify app、装配 services、注册 HTTP routes，并在 close hook 中关闭 storage。
- `createControlPlaneServices()` 选择 storage adapter、执行 connect/migrate/fixture seeding，并创建 ProductIntegration、AgentPackage、Tool、Session、Run、RunExecution、Evidence、Boundary services。
- `seedControlPlaneContractFixtures()` 读取 sample ProductIntegration、Tool Registry、Package Registry，把它们写入 repositories。
- `registerControlPlaneHttpRoutes()` 将 system/product/package/tool/session/run/worker/explain routes 绑定到 Fastify。
- `registerAgentSessionHttpRoutes()` 实现 session create/read/update/messages/summary/environment/runs/session-world/compact/close API。
- `registerAgentRunHttpRoutes()` 实现 run create/read/cancel/execute/evidence/confirmation API。
- `registerWorkerHttpRoutes()` 实现 worker list/read 和 execute-next API；execute-next 当前仍调用 Control Plane 内部 run execution service。
- `runControlPlaneRunner()` 是 runner poller：按配置循环调用 Control Plane execute-next，并记录 executed/idle 事件。
- `createRunnerPiAdapterPlan()` 和 runner payload/envelope modules 表达未来 runner 本地执行计划，但当前不是主要执行闭环。

### 12.5 SDK and product integration helpers

- `createWaggleClient()` 生成 typed HTTP client，封装 health、compatibility、protocol、productIntegrations、agentPackages、tools、sessions、runs、explain。
- `createToolProvider()` 帮产品侧实现 Product Tool Provider：验证请求、解析 `waggle.product_tool_call` envelope、定位 tool handler、返回 ok/ask/deny/error。
- `requireIdempotencyKey()` 帮产品工具强制读取 idempotency key。
- `businessEffectProposal()` 帮产品工具构造需要确认的业务影响提案。
- `createRunEventReducer()` 帮 CLI/Desktop/Honeydo 等 client 归并 run event，去重 sequence，维护 completed/failed 状态。

### 12.6 当前状态参考文档的作用

- `README` 说明仓库边界、禁止概念、当前 baseline。
- `Current Implementation` 说明已实现能力与未声明能力。
- `Engineering Framework` 说明命名、分层、验证和运行时边界。
- `Permission Model` 说明 Permission Guard 决策顺序与当前可执行子集。
- `Tool Registry` 说明工具注册与 Tool Proxy 模型。
- `PI Runtime Adapter Integration` 说明 PI 是执行 substrate、Waggle 是治理控制面。
- `Sandbox Runtime` 说明 sandbox 是 isolation policy，不等价于每 run 一定一个新进程。
- `Storage Profile Architecture` 说明 SQLite/PostgreSQL profiles 和 storage capability 差异。

## 13. 最短心智模型

如果只记一条主线，可以这样理解 Waggle：

```mermaid
flowchart TD
  Product["Product app decides workspace / session / package / user input"] --> Run["Waggle creates AgentRun and RunPermissionBoundary"]
  Run --> Context["Waggle packs governance context and allowed tools"]
  Context --> Runtime["Runtime adapter runs LLM loop"]
  Runtime --> Tools["LLM can only call Waggle-provided tools"]
  Tools --> Proxy["Tool calls must pass RuntimeToolExecutor / Permission Guard / Tool Proxy"]
  Proxy --> ProductBackend["Product Backend remains owner of business data and final writes"]
  Proxy --> Evidence["Waggle records trace / audit / evidence and exposes it to client / product"]
```

当前代码已经实现了这条主线的核心闭环：session/run/boundary/local PI runloop/tool executor/evidence。仍待补齐的是更完整的 context packer、独立 runner/sandbox、真正 streaming fanout、callback delivery 和生产级 Model Gateway。
