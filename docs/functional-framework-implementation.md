# Waggle 功能、框架与实现文档 v0.6

> 产品名称：Waggle
> 文档版本：v0.6
> 更新时间：2026-05-23
> 所属体系：CrewBeeLab Agent 基础设施
> 文档类型：功能设计 + 框架设计 + 生产实现文档
> 当前口径：RunPermissionBoundary 收敛版
> 目标读者：产品负责人、架构负责人、后端工程师、Runtime 工程师、AgentPackage 作者、ProductIntegration 接入方、安全/运维负责人、Dev Console 设计与实现团队

## 0. 文档定位与当前仓库投影

本文是 Waggle v0.6 功能、框架与生产实现设计的工程母稿，承接 `docs/product-positioning.md` 中的长期产品定位，并对齐完整 v0.6 RunPermissionBoundary 收敛版设计稿。它描述可实现、可测试、可部署、可验收的对象模型、运行链路、API / 数据模型方向、Runtime Adapter、Tool Proxy、Trace / Audit、Dev Console 与生产非功能需求。

当前仓库已经进入 v0.7 产品定位口径，但工程表面仍保持概念命名而非版本命名：配置样例、构建产物、schema descriptor id、repository id、模块名不嵌入 v0.6 / v0.7。本文中的 `V06` 类型名和 `.v0.6` 文件名是设计稿示例，不要求当前代码以版本号命名。

当前仓库的 HTTP skeleton route prefix 已统一为 `/waggle/v1`，不再保留历史品牌兼容路由。本文中的 `/waggle/v1` 是当前实现与后续 API 方向的统一口径。

## 1. v0.6 核心结论

Waggle v0.6 是在 v0.5 成熟 Agent Harness 框架之上的命名、产品边界和生产实现收敛版本。本版不是推翻 v0.5，而是完成四类升级：

```text
1. 执行边界命名收敛：统一使用 RunPermissionBoundary。
2. 工程实现收敛：API、Schema、数据库、Dev Console、Trace、Audit、Runtime Adapter 全部同步 v0.6 命名。
3. MVP 生产闭环收敛：从 PRD 进入可实现、可测试、可部署、可验收的工程设计。
4. 多产品、多 runtime 复用收敛：PlanBee、CrewBeeStudio、Coding Agent、OpenCode-like runtime、OpenClaw-like runtime、第三方 AgentPackage、product_api、project_workspace、native_harness、sandbox、eval 场景进入统一对象模型。
```

一句话：

> **Waggle 是 CrewBeeLab 的通用受控 Agent Harness / Agent Control Plane。它用 AgentPackage 定义能力，用 ProductIntegration 定义产品接入，用 AgentSession 承载上下文和可操作世界，用 AgentRun 推进一次执行，用 RunPermissionBoundary 表达本次执行的最小权限边界，用 RunnerWorker / ExecutionEnvironment / SandboxProfile 提供运行资源和隔离策略，用 Tool Proxy 治理所有工具调用，用 Trace / Audit 让 Agent 行动可解释、可追踪、可回放。**

核心模型：

```text
ProductIntegration     产品接入定义：工具命名空间、服务认证、回调协议、上下文协议、确认协议、数据边界。
AgentPackage           单入口、可发布、可评估、可回滚的 Agent 能力包；不包含 agents[] / modes[] / allowedModes / allowedAgents。
AgentSession           产品会话在 Waggle 中的 Agent 会话，承载上下文、历史、记忆、环境、权限和 runtime session 映射。
AgentRun / Turn        AgentSession 内的一次输入 / 一轮执行；不等于进程、不等于 sandbox、不等于 package。
RunPermissionBoundary  每次 AgentRun 的最小权限边界，表达 allowed / ask / denied tools、确认规则、沙盒规则、审计要求、过期时间、policy hash 和 cross-service verification 信息。
RunnerWorker           长期运行或临时运行的执行资源；默认不是 per-run process，不按 AgentPackage 一一创建。
ExecutionEnvironment   AgentSession 可操作的系统侧世界：product_api、project_workspace、native_harness、sandbox、eval。
SandboxProfile         隔离策略，可作用于 none / tool / run / session / workspace / environment。
Tool Proxy             所有工具调用的唯一出口，执行 schema validation、RunPermissionBoundary validation、Permission Guard、Confirmation Gate、Rate Limit、Idempotency、Credential Injection、Redaction、Trace / Audit。
```

## 2. v0.6 与 v0.5 的关键变化

### 2.1 命名收敛

v0.6 统一使用 `RunPermissionBoundary`。旧执行边界名称不再作为正式产品概念、API 名称、Schema 名称、数据库名称、Dev Console 名称或新示例名称。

| v0.5 / 历史口径 | v0.6 正式口径 | 处理方式 |
| --- | --- | --- |
| CapabilityToken | RunPermissionBoundary | 仅允许作为迁移期兼容 alias，不进入新 API / 新 DB / 新文档主概念 |
| capabilityToken | runPermissionBoundary | API、RuntimeInput、ToolExecutor 全部替换 |
| capability_token_issued | permission_boundary_compiled | Run 生命周期状态替换 |
| capability_tokens | run_permission_boundaries | 数据库表替换 |
| CapabilityToken Viewer | RunPermissionBoundary Viewer | Dev Console 替换 |
| TokenClaims | RunPermissionBoundaryRules / Claims | 只在内部签名实现中作为普通字段描述，不作为产品名 |

如果需要跨服务传递、签名或远程校验，应使用 signed / portable / remotely verifiable RunPermissionBoundary，而不是重新引入 token 概念。

### 2.2 Tool Proxy 治理对象更新

```text
RuntimeToolExecutor
  → Tool Proxy
  → Schema Validation
  → RunPermissionBoundary Validation
  → Permission Guard
  → Confirmation Gate
  → Rate Limit / Quota
  → Idempotency
  → Product Credential Injection
  → Product Tool Provider / Builtin Tool / Native Harness Tool
  → Result Redaction
  → Trace / Audit
```

### 2.3 MVP 生产路径

v0.6 MVP 必须证明：能装载一个 AgentPackage；能创建 AgentSession 和 AgentRun；能为每次 AgentRun 编译 RunPermissionBoundary；能让所有工具调用经过 Tool Proxy、权限校验和审计；能把结果、事件、提案或业务效果安全返回给产品。

## 3. 产品定位与边界

Waggle 是通用受控 Agent Harness / Agent Control Plane。更短版本：**Waggle 让 Agent 在明确的 RunPermissionBoundary 内行动。**英文定位：`Waggle is a governed Agent Harness that runs product-specific AgentPackages within explicit RunPermissionBoundaries.`

Waggle 是 Agent Harness、Agent Control Plane、AgentPackage Runtime、AgentSession Runtime、Tool Governance Layer、Permission Enforcement Layer、RunPermissionBoundary Compiler / Validator、Execution Environment Manager、Sandbox Policy Manager、Trace / Audit Infrastructure、AgentPackage Release Infrastructure、Runtime Adapter Host 和 Developer / Admin Control Plane。

Waggle 不是普通聊天后端、普通模型代理、无限权限自动化平台、业务数据库 owner、产品前端、工作流 DAG 引擎本身、OpenCode / OpenClaw clone、PI 的简单包装、某个产品的工具集合、让 Agent 自己修改自己的系统、让 Agent 任意访问 shell / 文件系统 / 数据库 / 网络的工具平台，也不是每次请求都新建进程的重型 sandbox orchestrator。

Product Backend 永远拥有业务数据库、业务实体生命周期、最终业务写入、用户确认、业务规则和面向用户的产品体验。Waggle 拥有 Agent 运行治理、AgentPackage 装载、AgentSession / AgentRun、RunPermissionBoundary、Tool Registry / Tool Proxy / Permission Guard、Context Packager、Memory Policy、Runtime Adapter、Trace / Audit、Eval / Release 和 Developer Console 管理面。

第一性原理：**Agent 不是系统管理员；Agent 是受限能力调用者。**Waggle 默认拒绝，而不是默认允许；使用能力白名单，而不是工具黑名单；使用受控工具，而不是任意 API；使用提案式写入，而不是自动提交；使用用户确认，而不是隐式执行；使用审计回放，而不是黑盒运行。

## 4. 总体架构

```text
Product UI / Product Backend
  ├─ 创建 AgentSession / AgentRun
  ├─ 展示结果、卡片、草稿、提案
  ├─ 拥有用户确认和最终业务写入
  └─ 提供 Product Tool Provider

Waggle Control Plane
  ├─ ProductIntegration Registry
  ├─ AgentPackage Registry / Bundle Loader
  ├─ Session Registry
  ├─ Run Lifecycle Manager
  ├─ RunPermissionBoundary Compiler / Validator
  ├─ Scheduler
  ├─ Tool Registry / Tool Proxy
  ├─ Context Packager / Memory Service
  ├─ Trace / Audit / Event Service
  ├─ Release / Eval Service
  └─ Dev Console API

RunnerWorker Pool
  ├─ runner-product-api
  ├─ runner-coding-workspace
  ├─ runner-native-harness
  └─ runner-sandbox-job

Runtime Adapters
  ├─ PiCoreAdapter
  ├─ PiCodingSdkAdapter
  ├─ OpenCodeAdapter
  ├─ OpenClawAdapter
  ├─ OpenAI Agents Adapter
  ├─ Codex / Claude Code Adapter
  └─ MockAdapter

Execution Environments
  ├─ product_api
  ├─ project_workspace
  ├─ native_harness
  ├─ sandbox
  └─ eval
```

运行链路：

```text
1. Product Backend 创建或复用 AgentSession。
2. Product Backend 在 AgentSession 内创建 AgentRun。
3. Control Plane 校验 product / workspace / actor / package / release 状态。
4. Session Registry 解析 SessionWorld。
5. Package Registry 加载 released AgentPackage Bundle。
6. Tool Registry 解析工具定义。
7. RunPermissionBoundaryCompiler 编译本次 run 的权限边界。
8. Context Packager 组装 model_context 与 runtime_context。
9. Scheduler 选择 RunnerWorker。
10. RunnerWorker 调用 RuntimeAdapter.executeTurn。
11. RuntimeAdapter 产生消息与 tool call。
12. RuntimeToolExecutor 将 tool call 交给 Tool Proxy。
13. Tool Proxy 进行 schema / boundary / permission / confirmation / idempotency / audit 校验。
14. Product Tool Provider 或 Builtin Tool 执行确定性逻辑。
15. RuntimeAdapter 继续 agent loop，直到 terminal。
16. Control Plane 更新 SessionContext / Trace / Audit / Events。
17. Product Callback / SSE / Polling 返回结果、进度、卡片、草稿或 BusinessEffectProposal。
```

对象关系：

```text
ProductIntegration 1 ─── n AgentPackage
ProductIntegration 1 ─── n ProductToolProvider / ProductCallback / ProductContextProvider
AgentPackage 1 ─── n AgentPackageVersion / ReleaseRecord / EvalResult
AgentPackage 1 ─── n AgentSession
AgentSession 1 ─── n AgentRun
AgentSession 1 ─── 1 SessionContext / ExecutionEnvironmentRef
AgentSession 1 ─── 0..n SandboxInstanceRef / NativeRuntimeSessionRef
RunnerWorkerPool 1 ─── n RunnerWorker
RunnerWorker 1 ─── n AgentSession / AgentRun
AgentRun 1 ─── 1 RunPermissionBoundary
AgentRun 1 ─── n ToolCall / RunEvent / TraceEvent / AuditRecord
ToolCall 1 ─── 1 PermissionDecision
ToolCall 1 ─── 0..1 ConfirmationRequest / BusinessEffectProposal
```

## 5. 核心对象模型

### 5.1 ProductIntegration

ProductIntegration 是产品接入定义，描述工具命名空间、工具服务提供方式、服务间认证、事件回调、产品上下文、用户确认协议、数据边界和产品侧责任。ProductIntegration 不等于 AgentPackage；一个产品通常只有一个 ProductIntegration，但可以挂载多个 AgentPackage。

ProductIntegration 验收：产品工具命名空间明确；Tool Provider endpoint 可访问；服务间认证已配置；Callback / SSE / polling 已配置；Context Provider 已配置；ConfirmationBridge 已配置；DataBoundary 已声明；Product Backend 不被 Waggle 替代。

ProductIntegrationManifestV06 契约必须覆盖：`schemaVersion`、`productId`、`displayName`、`version`、`toolProvider`、`callback`、`contextProvider`、`confirmationBridge`、`dataBoundary`。其中 Tool Provider 定义 protocol / auth / allowed namespaces / timeout / retry / redaction；Callback 定义 webhook / SSE / polling / none；ConfirmationBridge 明确 product_owned / waggle_dev_only / none；DataBoundary 明确业务数据库归属 Product Backend、Waggle 不存业务对象全文、trace payload 和 PII 策略。

### 5.2 AgentPackage

AgentPackage 是 Waggle 的最小可发布 Agent 能力单元。一个 AgentPackage 必须有一个主要职责、一个运行入口、一组工具声明、一组权限策略、一个上下文策略、一个输出合同、一组评估用例，并可独立发布、回滚和审计。AgentPackage 不包含 `agents[]`、`modes[]`、`allowedModes`、`allowedAgents` 或 `agentId + mode`。

应该拆成独立 AgentPackage 的情况：有独立用户入口、独立 mission / prompt、明显不同工具权限、不同输出合同、需要独立 eval、需要独立发布 / 回滚、互相干扰会带来风险。不应因同一能力的语气差异、简洁 / 详细输出风格、同一工具集下的小 prompt fragment 或少量偏好设置而拆包。

CAP source 到 Waggle Bundle 的映射：`package.yaml` → AgentPackageManifest；`agent.md` / `team.yaml` → RuntimePromptBundle / TeamDefinition；`policy.yaml` → PackagePermissionPolicy；`context.yaml` → ContextPackingPolicy、ModelContextPolicy、RuntimeContextPolicy；ProductIntegration manifest → ProductIntegrationRecord；`tools.yaml` → ToolDefinition refs / schema supplements；`evals.yaml` → EvalPlan。

AgentPackageManifestV06 契约必须覆盖：`schemaVersion`、`packageId`、`version`、`productIntegrationId`、display / owner、runtime adapter / workerProfile / isolationProfile、profile mission / instructions / nonGoals / completionGate、tools、permissions、context、session、environment、outputContract、events、evals 和 examples。Compiled Bundle 至少包含 manifestHash、promptHash、toolSchemaHash、policyHash、contextPolicyHash、memoryScopeHash、outputContractHash、evalHash、bundleSignature、compiledAt 和 compiledBy。

### 5.3 AgentSession

AgentSession 是核心会话单位，不是进程，也不是一次请求。它表示一个产品会话在 Waggle 中对应的 Agent 会话，持有 product / workspace / actor / package 绑定、上下文、历史消息、摘要、记忆引用、工具历史、权限历史、环境引用、沙盒状态、native runtime session 映射、trace pointer 和 audit pointer。

Session API 原则：一个外部 product session 默认对应一个 Waggle AgentSession；不要每条消息创建新 Session；Run 使用 `session.packageRef`；如果产品要切换 AgentPackage，应创建新 Session 或显式 migrate session package binding。

AgentSessionRecord 至少包含 `id`、`productId`、`productSessionId`、`workspaceId`、`actorUserId`、`packageRef`、`status`、`environmentId`、`currentWorkerId`、`createdAt`、`updatedAt`、`closedAt` 和 `metadata`。SessionWorld 聚合 session、context、environment、sandbox refs、native runtime refs、permission state、available tools 和 recent trace refs。

### 5.4 AgentRun

AgentRun 是 AgentSession 内的一次执行。触发来源可以是用户消息、产品后端任务、外部 webhook、Flow node 或 eval case。AgentRun 不等于新进程、新 sandbox、新 AgentPackage 或新 ProductIntegration。

Run 状态流：`created → session_resolved → package_loaded → permission_boundary_compiled → context_packed → worker_scheduled → running → waiting_for_tool / waiting_for_confirmation → succeeded / failed / cancelled / expired`。

AgentRunRecord 至少包含 `id`、`sessionId`、`productId`、`workspaceId`、`actorUserId`、`packageRef`、`status`、`inputRef`、`runPermissionBoundaryId`、`workerId`、`environmentId`、`idempotencyKey`、`startedAt`、`completedAt`、`createdAt`、`updatedAt` 和 `failure`。RunRequest 不包含 `agentId` 或 `mode`，且 Run 使用 `session.packageRef`。

### 5.5 RunPermissionBoundary

RunPermissionBoundary 是一次 AgentRun 的最小权限边界，也是 Waggle 中唯一正式的执行边界概念。它表达在这一次 AgentRun 中，这个 AgentPackage 代表这个 actor，在这个 product / workspace / session / environment 下，可以调用哪些工具、哪些动作必须询问、哪些动作禁止、受到哪些沙盒约束、需要哪些审计要求、何时过期、如何被解释和验证。

RunPermissionBoundary 由以下规则交集编译：Waggle global safety policy、ProductIntegration policy、AgentPackage permissions、ToolDefinition risk / effect metadata、User / Workspace permission、AgentSession state、ExecutionEnvironment capability、SandboxProfile、RunRequest context、Confirmation policy 和 Deployment policy。

RunPermissionBoundary 不是用户登录凭证、产品 service credential、模型 API key、RunnerWorker 的业务访问令牌、可以绕过 Tool Proxy 的授权票据，也不是 Agent 可以自我修改的策略对象。产品真实凭证必须保留在 Tool Proxy、Secret Store、ProductIntegration credential manager 或 Product Backend 中。

RunPermissionBoundaryRecord 至少包含 run / session / product / workspace / actor / package / environment 绑定，`allowedTools`、`askTools`、`deniedTools`、`confirmationRules`、`sandboxRules`、`auditRequirements`、`dataBoundaryRules`、`rateLimitRules`、`idempotencyRules`、`policyHash`、`toolSchemaHash`、`packageHash`、`boundaryHash`、`portableVerification`、`expiresAt`、`createdAt`、`compiledBy` 和 `status`。ToolBoundaryRule 至少表达 tool / namespace / effect / riskLevel / decision / reason / inputConstraints / outputRedaction / requiresHumanConfirmation / maxCallsPerRun / timeoutMs。

## 6. Tool Registry、Tool Policy 与 Product Tool Provider

ToolDefinition 只描述工具本身，不描述哪个 AgentPackage 可以使用它，不包含 `allowedAgents` 或 `allowedModes`。工具授权链路是：Tool Registry 定义工具能力；ProductIntegration 提供工具实现；AgentPackage 声明工具需求；RunPermissionBoundaryCompiler 编译本次 run 的工具边界；Tool Proxy 基于 RunPermissionBoundary 对每次 tool call 做最终校验。

Tool 设计原则：一个 tool 一个清晰动作；命名使用 `<product-or-domain>.<resource>.<action>`；read / draft / propose / write / destructive 必须分清楚；写入类工具必须支持 idempotency key；高风险工具必须有 confirmation policy；Tool output 必须结构化；Tool result 必须可 redaction；不要设计 `product.api.call`、`execute_anything` 或 `manage_everything`。

ToolDefinitionV06 契约必须覆盖 name / version / description / namespace / implementationType / inputSchema / outputSchema / riskLevel / effect / confirmationRequired / directBusinessWrite / idempotencyRequired / sandboxRequirement / redactionPolicy / executionMode / timeoutMs。ToolDefinition 的职责是描述工具本身；AgentPackage 是否可用该工具只由 package 声明与 RunPermissionBoundary 编译结果决定。

Product Tool Provider 是产品后端暴露给 Waggle Tool Proxy 的受控工具服务。它不是前端 API，也不是通用后端 API。它接收 Waggle Tool Proxy 调用，验证 Waggle service auth / HMAC / mTLS，验证 workspace / actor / product session，执行产品业务规则，返回结构化 ToolResult，不返回过量敏感数据。

推荐 HTTP 形态：`POST /agent-tools/{toolName}`，携带 Waggle service auth 与 `X-Waggle-Run-Id`、`X-Waggle-Session-Id`、`X-Waggle-Workspace-Id`、`X-Waggle-Actor-User-Id`、`X-Waggle-Idempotency-Key`。该端点由 Product Tool Provider 提供给 Tool Proxy，不是 Runner 或模型可直连的产品 API。

## 7. Tool Proxy、Confirmation 与 BusinessEffectProposal

Tool Proxy 是所有工具调用的唯一出口，不接受模型直接调用产品工具、Runner 直接调用产品工具、Runtime Adapter 绕过 Permission Guard、AgentPackage 自行安装工具或提升权限、Agent 直接访问产品数据库 / 前端 API / service credential。

ToolExecutionInput 必须包含 runId、sessionId、toolCallId、toolName、input、runPermissionBoundary、idempotencyKey 和 runtimeContext。ToolExecutionResult 必须表达 toolCallId、status、output / modelVisibleOutput / userVisibleText / card / businessEffectProposal、auditRef、traceRef 和 redaction。PermissionDecision 必须包含 runId、toolCallId、toolName、decision、reason、matchedRuleIds、runPermissionBoundaryId、requiresConfirmation 和 createdAt。

业务写入必须由 Product Backend 执行；用户确认必须由 Product UI / Product Backend 拥有；Waggle 可以生成和传递 BusinessEffectProposal；Waggle 不直接写产品业务数据库，不拥有业务实体生命周期。

BusinessEffectProposal 必须表达 proposal id、run / product / workspace 绑定、summary、actions、requiresConfirmation、editable、riskLevel、sourceRefs 和 createdAt。Confirmation flow：Agent 通过工具生成 BusinessEffectProposal；Waggle 发出 artifact.created / run.waiting_for_confirmation event；Product UI 展示确认卡；用户确认、编辑或拒绝；Product Backend 调用自己的确定性执行器完成写入；Product Backend 将 confirmation result 回传 Waggle；Waggle 记录 audit，并按策略 resume run 或结束 run。

## 8. Session Context、Memory 与 Context Packager

Waggle 必须区分 model_context 和 runtime_context。model_context 是模型可见信息，可包含用户消息、会话摘要、脱敏产品上下文、资源摘要、工具结果摘要；runtime_context 是工具和运行时可见但模型不应直接看到的信息，可包含 actorUserId、workspaceId、productSessionId、runId、traceId、runPermissionBoundaryId、service credential ref、internal policy hash 和 raw tool auth。

Memory 层级包括 session memory、user memory、workspace memory、package memory 和 project context memory。Context Packager 优先级是 System Safety Policy > ProductIntegration Boundary > AgentPackage Prompt > RunPermissionBoundary summary > Current User Input > Product Context > Session Summary > Relevant Memory > ExecutionEnvironment State > Tool Results。

禁止注入 raw service credential、model provider key、数据库连接串、权限策略签名密钥、产品后端内部源码、未经授权的用户数据和未脱敏业务对象全文。

## 9. ExecutionEnvironment、SandboxProfile 与 RunnerWorker

ExecutionEnvironment 是 AgentSession 可操作的系统侧世界，类型包括 `product_api`、`project_workspace`、`native_harness`、`sandbox` 和 `eval`。SandboxProfile 是隔离策略，定义 scope、backend、filesystem、network、shell、mounts、secrets、lifecycle 和 timeoutPolicy。

默认策略：product_api 场景不开放 shell、filesystem、任意网络，只通过 Tool Proxy 调产品工具；coding workspace 绑定 repo / worktree，文件、shell、network 均受 SandboxProfile 和 RunPermissionBoundary 控制；native_harness 维护 native session，工具和权限映射到 Waggle；eval / third-party / high-risk 进入 sandbox_job。

RunnerWorker 是执行资源，不是 Agent 本体。调度原则：product_api 任务进入 runner-product-api；coding_workspace 任务进入绑定 repo / worktree 的 runner-coding-workspace；native_harness 任务进入维护 native session 的 runner-native-harness；high-risk / eval / third-party 任务进入 runner-sandbox-job；同一 AgentSession 的连续 Run 尽量进入同一 Worker；高风险任务可强制进入独立 sandbox worker。

## 10. Runtime Adapter 与 PI Runtime 集成

Runtime Adapter 只能调用 RuntimeToolExecutor，不能直接调用 Product Tool Provider，不能直接读取 ProductIntegration credential，不能解释或放宽 RunPermissionBoundary。RuntimeToolExecutor 内部必须调用 Tool Proxy，Tool Proxy 是权威安全边界。

PI 是执行底座，Waggle 是治理控制面。PI 负责 Agent loop、模型调用机制、tool-calling mechanics、streaming event surface 和 AgentMessage / AgentTool / AgentEvent mechanics。Waggle 负责 Run lifecycle、Package Registry、Tool Registry、RunPermissionBoundary、Permission Guard、Tool Proxy、Sandbox Runtime、Model Gateway、Memory Service、Context Packager、Trace / Audit、Eval / Proposal / Release、Product boundary 和 User confirmation bridge。

PI 双路径：生产主路径是 `PiCoreAdapter → pi-agent-core`；开发 / Playground 路径是 `PiCodingSdkAdapter → pi-coding-agent createAgentSession()`。PiCoreAdapter 必须满足 Waggle owns messages / context packing / tools / permission / events / trace / retry / resume / environment / sandbox policy，PI owns only runtime mechanics。PiCodingSdkAdapter 只用于本地开发、Developer Console Playground、集成验证、临时 demo 和 PI 功能探索。

PI 集成验收：`packages/core` 和 `packages/protocol` 不 import PI packages；`apps/control-plane` 不直接运行 PI；`packages/runtime-pi` 是唯一允许 import PI packages 的 workspace package；所有 tool call 经过 RuntimeToolExecutor；PI 内建 read/bash/edit/write 生产环境禁用；PI extension discovery、project settings、auth files 生产环境禁用或忽略。

Native harness adapter 方向：OpenCodeAdapter / OpenClawAdapter 的目标不是把 Waggle 改成对应宿主，而是在 native_harness worker 中维护宿主 server / session，把 Waggle AgentSession 映射到 native session，把 AgentPackage 投影为宿主 agent / permission / sandbox config，并将 message / tool / diff / permission / sandbox events 映射回 Waggle RunEvent / TraceEvent / AuditRecord。Waggle core 不依赖宿主 core，高风险 host operations 必须继续进入 Permission Guard / user confirmation。

## 11. Control Plane API 方向

当前仓库 skeleton route prefix 是 `/waggle/v1`。以下 API 方向直接以 `/waggle/v1` 为 canonical path，不再描述历史品牌兼容层。

核心 API 组：ProductIntegration、AgentPackage、Session、Run、Tools、Dev Explain。RunRequest 不包含 `agentId`，不包含 `mode`；Run 使用 `session.packageRef`；RunPermissionBoundary 由 Control Plane 编译，不由产品提交；Tool execution 不对产品或 Runner 公开为任意直连 API，所有 runtime tool calls 走内部 Tool Proxy。

ProductIntegration API：

```http
POST   /waggle/v1/product-integrations
GET    /waggle/v1/product-integrations/{productId}
PATCH  /waggle/v1/product-integrations/{productId}
GET    /waggle/v1/product-integrations/{productId}/tools
POST   /waggle/v1/product-integrations/{productId}/verify
```

AgentPackage API：

```http
POST   /waggle/v1/packages
GET    /waggle/v1/packages
GET    /waggle/v1/packages/{packageId}
POST   /waggle/v1/packages/{packageId}/versions
POST   /waggle/v1/packages/{packageId}/versions/{version}/validate
POST   /waggle/v1/packages/{packageId}/versions/{version}/eval
POST   /waggle/v1/packages/{packageId}/versions/{version}/release
POST   /waggle/v1/packages/{packageId}/versions/{version}/rollback
```

Session API：

```http
POST   /waggle/v1/sessions
GET    /waggle/v1/sessions/{sessionId}
PATCH  /waggle/v1/sessions/{sessionId}
GET    /waggle/v1/sessions/{sessionId}/messages
GET    /waggle/v1/sessions/{sessionId}/summary
GET    /waggle/v1/sessions/{sessionId}/environment
GET    /waggle/v1/sessions/{sessionId}/runs
POST   /waggle/v1/sessions/{sessionId}/compact
POST   /waggle/v1/sessions/{sessionId}/close
```

Run API 关键面：创建 session-bound run；读取 run；取消 run；读取 events / trace / audit / tool-calls / permission-decisions / run-permission-boundary；提交 confirmations。

```http
POST   /waggle/v1/sessions/{sessionId}/runs
GET    /waggle/v1/runs/{runId}
POST   /waggle/v1/runs/{runId}/cancel
GET    /waggle/v1/runs/{runId}/events
GET    /waggle/v1/runs/{runId}/trace
GET    /waggle/v1/runs/{runId}/audit
GET    /waggle/v1/runs/{runId}/tool-calls
GET    /waggle/v1/runs/{runId}/permission-decisions
GET    /waggle/v1/runs/{runId}/run-permission-boundary
POST   /waggle/v1/runs/{runId}/confirmations
```

Tool API：

```http
GET    /waggle/v1/tools
GET    /waggle/v1/tools/{toolName}
POST   /waggle/v1/tools/validate
POST   /waggle/v1/tools/explain-permission
```

Dev Explain API 关键面：permission、run-permission-boundary、sandbox、scheduler、session-world、tool-call。

```http
POST /waggle/v1/dev/explain/permission
POST /waggle/v1/dev/explain/run-permission-boundary
POST /waggle/v1/dev/explain/sandbox
POST /waggle/v1/dev/explain/scheduler
POST /waggle/v1/dev/explain/session-world
POST /waggle/v1/dev/explain/tool-call
```

## 12. Events、Trace 与 Audit

RunEvent 面向 product callback / SSE / UI 展示；TraceEvent 记录过程，用于回放和排障；AuditRecord 记录责任。Event ordering 不变量：sequence 对每个 run 单调递增；message.completed 必须在下一次工具 preflight 前持久化；permission decisions 必须记录 trace 和 audit；callback 重试不得重复写 trace rows；product callback events 必须幂等；RunPermissionBoundary 编译事件必须早于任何 tool call 事件。

常见 RunEvent 类型包括：`run.created`、`run.session_resolved`、`run.package_loaded`、`run.permission_boundary_compiled`、`run.context_packed`、`run.worker_scheduled`、`run.started`、`message.delta`、`message.completed`、`tool.call.started`、`tool.call.completed`、`tool.call.failed`、`tool.call.denied`、`permission.decision.created`、`artifact.created`、`run.waiting_for_confirmation`、`confirmation.recorded`、`run.completed`、`run.failed`。TraceEvent actor 覆盖 system / runtime / model / agent / tool / permission_guard / product；AuditRecord 必须包含 product / workspace / actor / package / runPermissionBoundary 责任绑定。

## 13. Dev Console

Dev Console 是开发者和管理员控制台，不是普通用户界面。MVP 必须支持查看 ProductIntegration、AgentPackage / Version / Release、AgentSession、SessionWorld、AgentRun、ExecutionEnvironment、RunnerWorkerPool / RunnerWorker、SandboxProfile / SandboxInstance、RunPermissionBoundary、ToolDefinition / ToolCall、PermissionDecision、ConfirmationRequest、BusinessEffectProposal、NativeRuntimeSession 映射、Trace / Audit、RuntimeAdapter health 和 Model Gateway status。

Explain 能力包括 Permission Explain、RunPermissionBoundary Explain、Sandbox Explain、Scheduler Explain、SessionWorld Explain 和 ToolCall Explain。RunPermissionBoundary Viewer 显示 run / session / package / product / workspace / actor / environment 绑定、allowed / ask / denied tools、confirmation rules、sandbox rules、audit requirements、data boundary rules、policy hash / tool schema hash / package hash / boundary hash、expiresAt / status 和 portable verification 状态。

## 14. 数据模型方向

核心表包括 product_integrations、product_integration_versions、agent_packages、agent_package_versions、agent_package_releases、agent_sessions、agent_session_messages、agent_session_summaries、agent_runs、run_inputs、run_permission_boundaries、execution_environments、sandbox_profiles、sandbox_instances、native_runtime_sessions、runner_worker_pools、runner_workers、tool_definitions、resolved_tools、tool_calls、permission_decisions、confirmation_requests、business_effect_proposals、business_effect_results、run_events、trace_events、audit_records、memory_records、eval_plans、eval_results、model_configs、release_records 和 proposal_records。

`run_permission_boundaries` 是正式存储概念。索引至少覆盖 run_id、session_id、product_id + workspace_id、tool_calls.run_id、trace_events(run_id, sequence)、audit_records.run_id 和 agent_sessions(product_id, product_session_id)。当前仓库的 MVP storage scaffold 使用 repository payload 表表达这些概念，生产 schema 迁移仍是后续实现任务。

生产 PostgreSQL 方向的 `run_permission_boundaries` 表必须至少包含：id、run_id、session_id、product_id、workspace_id、actor_user_id、package_id、package_version、environment_id、allowed_tools_json、ask_tools_json、denied_tools_json、confirmation_rules_json、sandbox_rules_json、audit_requirements_json、data_boundary_rules_json、policy_hash、tool_schema_hash、package_hash、boundary_hash、portable_verification_json、status、expires_at、created_at。核心索引必须覆盖 `idx_rpb_run_id`、`idx_rpb_session_id`、`idx_rpb_product_workspace`、`idx_tool_calls_run_id`、`idx_trace_events_run_seq`、`idx_audit_records_run_id`、`idx_agent_sessions_product_session`。

## 15. 仓库结构投影

当前仓库按最小稳定边界组织：

```text
apps/control-plane     Fastify Control Plane API skeleton
apps/runner            sandbox / run-envelope execution boundary skeleton
apps/dev-console       Developer/Admin console information architecture
packages/protocol           external contracts, schema descriptors, JSON Schema, Zod seams, client seam
packages/core          product-agnostic governance rules, registries, sessions, runs, permissions, runtime contracts, storage seams, trace/audit seams
packages/runtime-pi    the only package allowed to import @earendil-works/* PI packages
examples               product-agnostic sample AgentPackage / ProductIntegration / Tool Provider / Callback fixtures
config                 product-agnostic security, tool registry, package registry, worker pool, sandbox profile fixtures
```

未来真正接入 OpenCode / OpenClaw / OpenAI Agents SDK / mock runtime 并需要独立发布、部署或依赖隔离时，才新增对应 runtime package；不要提前创建空 package 作为架构展示。

## 16. 部署架构与生产非功能需求

单产品私有化部署：Product App / Backend → Waggle Control Plane → RunnerWorker Pool → Tool Proxy → Product Tool Provider → PostgreSQL / Redis / Object Storage / Model Gateway。多产品部署必须隔离 product namespace、workspace、credential、tool namespace、package registry scope、trace payload visibility 和 audit query scope。

生产安全：权限 fail closed；工具白名单；最小权限；产品凭证不进模型；模型密钥不进 sandbox；高风险动作确认；破坏性动作二次确认；Trace / Audit 全链路。

可靠性：Run timeout、Tool timeout、Model stream timeout、Idle timeout、Sandbox activeDeadlineSeconds、Callback retry with idempotency、Tool retry only for idempotent tools、Run cancel、Worker health check、Failed run replay。

性能目标：Create run API p95 < 500ms（不含 runtime 执行）；Tool Proxy preflight p95 < 100ms；Event stream end-to-end delay p95 < 500ms；RunPermissionBoundary compile p95 < 300ms for normal package；Trace append p95 < 50ms；Dev Console run query p95 < 1s for recent runs。

可观测性：Run status metrics、Tool call latency、Permission decision distribution、Boundary compile failures、Callback delivery failures、Runtime adapter failures、Worker health、Sandbox failures、Model gateway latency / cost、Trace persistence failures。

## 17. 测试策略

Unit tests：RunPermissionBoundaryCompiler rule intersection、RunPermissionBoundaryValidator expiration / revoked / tool match、Tool Proxy schema validation、Permission Guard allow / ask / deny、Context Packager model_context / runtime_context 分离、ProductIntegration manifest validation、AgentPackage manifest validation、SessionWorld resolver、Scheduler decision、SandboxProfile resolver、Trace event ordering、Audit record creation。

Runtime adapter tests：PiCoreAdapter maps Waggle tools to PI tools；PiCoreAdapter maps PI events to Waggle events；PiCoreAdapter calls RuntimeToolExecutor for every tool；PiCoreAdapter never calls product API directly；PiCodingSdkAdapter uses `noTools: "builtin"` when custom tools exist；LockedResourceLoader returns no user extensions in production；ModelBridge never exposes raw API key to sandbox。

Integration tests：Create ProductIntegration → register AgentPackage → create Session → create Run；Run compiles RunPermissionBoundary before runtime starts；Tool call goes through Tool Proxy and Permission Guard；protected tool is denied；ask tool creates confirmation request；BusinessEffectProposal returns to product callback；Trace events persist in sequence；Audit records include runPermissionBoundaryId；Run can be cancelled；Run timeout fails closed。

Regression tests：No new API field uses deprecated execution-boundary naming；No database table uses deprecated execution-boundary naming；No Dev Console view uses deprecated execution-boundary naming；ToolDefinition does not include allowedAgents / allowedModes；RunRequest does not include agentId / mode；Product-specific names do not appear in core / sdk / runtime-pi except samples and docs.

## 18. 实现路线

```text
Phase 0：Contracts First
  ProductIntegrationManifest、AgentPackageManifest、ToolDefinition、RunPermissionBoundary、RunEvent、TraceEvent、AuditRecord、BusinessEffectProposal、Confirmation protocol、RuntimeAdapter。

Phase 1：核心 Registry 与 Storage
  ProductIntegration Registry、AgentPackage Registry、Tool Registry、Release Registry、PostgreSQL repositories、Redis run state / event stream、Local file registry fallback。

Phase 2：Session / Run Runtime
  Session Registry、SessionContext store、SessionWorld resolver、Create / get / compact / close session、Session-bound run creation、Run lifecycle manager、Idempotency key handling。

Phase 3：RunPermissionBoundary
  RunPermissionBoundaryCompiler、RunPermissionBoundaryValidator、RunPermissionBoundaryExplain、run_permission_boundaries table、permission_boundary_compiled lifecycle event、Tool Proxy boundary validation。

Phase 4：Tool Proxy 与 Product Tool Provider
  Tool Proxy HTTP client、Schema validation、Permission Guard、Confirmation Gate、Rate limit / quota、Idempotency manager、Product credential injection、Result redaction、Tool trace / audit。

Phase 5：Runtime Adapter 与 RunnerWorker
  RuntimeAdapter contract、PiCoreAdapter production path、PiCodingSdkAdapter dev path、MockAdapter、RunnerWorker Pool、Scheduler、runner-product-api 长期 worker、runner-sandbox-job entrypoint。

Phase 6：Trace / Audit / Events / Callback
  RunEvent stream、Product callback / SSE / polling、Trace recorder、Audit recorder、Replay query、Callback idempotency。

Phase 7：Dev Console MVP
  Runs viewer、Trace viewer、Audit viewer、AgentPackage viewer、ProductIntegration viewer、Tool viewer、RunPermissionBoundary viewer、Permission explain、Sandbox explain、Scheduler explain、SessionWorld viewer。

Phase 8：首个真实产品接入
  ProductIntegration、首个 focused AgentPackage、Product Tool Provider、confirmation UI、BusinessEffectProposal 到 Product Backend deterministic executor、基础 evals、生产验收。

Phase 9：多产品与 coding 场景接入
  CrewBeeStudio ProductIntegration、coding TeamPackage、project_workspace ExecutionEnvironment、runner-coding-workspace、native session mapping、coding trace / diff / permission events。
```

## 19. 场景接入方向

`product_api` 场景用于低风险业务 Agent：workerProfile = product_api，environmentType = product_api，sandboxScope = none / product_api，shell = deny，filesystem = none，network = product_only，secrets = proxy_only。验收重点是 ProductIntegration 可注册、多个 AgentPackage 可注册、product session 可创建 Waggle AgentSession、每次用户消息创建 AgentRun、Run 不启动新进程、工具调用只经过 Tool Proxy、真实业务写入只由 Product Backend 执行。

首个 product_api 垂直切片建议以 PlanBee 形态验证：`planbee` ProductIntegration 负责 `planbee.*` tool namespace、HMAC / mTLS / service credential、SSE / webhook callback、currentRoute / visible resources / workspace settings context、BusinessEffectProposal confirmation 和 data boundary；首个 P0 AgentPackage 是 `planbee.todo-manager`，负责自然语言 / 会议记录到候选 Todo、语义查重、生成可编辑可确认的 BusinessEffectProposal，最终写库仍由 PlanBee Backend 执行。`planbee.decision-council`、`planbee.docs-assistant`、`planbee.chat-assistant` 是后续独立 package，而不是一个大 package 的 mode。

`project_workspace` / coding 场景用于 coding Agent Team：RunnerWorker 绑定 project / worktree，可承载多个 coding AgentSession，文件、shell、network 受 SandboxProfile 和 RunPermissionBoundary 控制。Native harness adapter 将外部 session 映射到 Waggle AgentSession，并将 message / tool / diff / permission events 映射到 Waggle RunEvent / TraceEvent。Waggle core 不直接依赖 native harness core。

CrewBeeStudio / Coding Agent 接入方向：`crewbee-studio` ProductIntegration，`crewbee.coding-team`、`crewbee.code-reviewer`、`crewbee.project-context-builder` 等独立 AgentPackage；ExecutionEnvironment 是 `project_workspace`，包含 repoRef / worktreeRef / projectPath / native harness session refs；Runner 策略是长期 `runner-coding-workspace` 绑定 project / worktree，高风险命令默认 ask。

`sandbox_job` 场景用于第三方 AgentPackage、未知工具、带 shell 的自动化任务、外部网页或邮件处理、eval batch、不可信业务输入。策略是 sandboxScope = run 或 session，network = none 或 allowlist，filesystem = isolated rw，secrets = none 或 proxy_only，product credentials = proxy_only，shell = deny / ask。

## 20. 安全不变量与验收标准

Waggle 必须满足：Agent 无产品 service credential；Agent 无直接 DB 访问；Agent 无默认 shell；Agent 无默认任意文件读写；Agent 无默认任意网络；Agent 无 package / permission / tool 修改能力；Agent 无 sandbox elevated escape hatch；Agent 不能修改或伪造 RunPermissionBoundary；Tool call 必须经过 schema validation、RunPermissionBoundary validation、Permission Guard、Trace 和 Audit；业务写入必须由 Product Backend 执行；用户确认必须由 Product UI / Product Backend 拥有。

失败关闭规则：无法校验权限则 deny；无法读取 package policy 则 fail run；无法写 trace 则 fail run，不能继续高风险动作；无法验证 RunPermissionBoundary 则 deny；无法安全访问 product tool 则 fail tool call；无法确认用户确认状态则不执行业务写入。

架构验收：AgentPackage 不包含 mode；RunRequest 不包含 agentId / mode；ToolDefinition 不包含 allowedAgents / allowedModes；ProductIntegration 独立存在；AgentSession 独立存在；AgentRun 必须属于 AgentSession；RunnerWorker 不按 AgentPackage 创建；SandboxProfile 不等于 Runner；RunPermissionBoundary 是每次 AgentRun 的最小权限边界；新 API / Schema / DB / Dev Console 不使用旧执行边界命名。

MVP 功能验收：能注册 ProductIntegration；能注册 AgentPackage；能 validate / release / rollback AgentPackage version；能创建 AgentSession；能创建 AgentRun；能编译 RunPermissionBoundary；能调度 RunnerWorker；能通过 RuntimeAdapter 推进 Run；所有 tool call 经过 Tool Proxy；能生成 PermissionDecision；能生成 BusinessEffectProposal；能等待并记录 product confirmation；能写 Trace / Audit；能通过 Product Callback / SSE 返回事件；Dev Console 能查看 run / trace / tools / boundary / explain。

## 21. v0.5 → v0.6 迁移清单

文档迁移：所有正式文档使用 RunPermissionBoundary；删除旧执行边界名作为章节主标题；PI Runtime 文档中的 legacy execution-boundary 字段改为 runPermissionBoundary；外部接入手册中的工具校验链路改为 RunPermissionBoundary Validation；CAP 文档中 permission boundary projection 保留，运行时输出改为 RunPermissionBoundary inputs；Dev Console 文档改为 RunPermissionBoundary Viewer。

API 迁移：`GET /runs/{runId}/permission-boundary` → `GET /runs/{runId}/run-permission-boundary`；legacy execution-boundary field → `runPermissionBoundary`；legacy execution-boundary id → `runPermissionBoundaryId`；legacy issued status → `permission_boundary_compiled`；legacy viewer → `RunPermissionBoundary Viewer`。

数据库迁移：旧表如存在，仅作为 compatibility migration source；新表统一为 `run_permission_boundaries`；Audit 字段统一为 `run_permission_boundary_id`；Trace event 统一为 `run.permission_boundary_compiled`。

代码命名迁移：`capability-token/` → `run-permission-boundary/`；`CapabilityTokenCompiler` → `RunPermissionBoundaryCompiler`；`CapabilityTokenValidator` → `RunPermissionBoundaryValidator`；`CapabilityTokenRecord` → `RunPermissionBoundaryRecord`；`capabilityToken` → `runPermissionBoundary`；`capabilityTokenId` → `runPermissionBoundaryId`。

兼容策略：迁移期可以接受旧字段输入，但必须只在 compatibility layer 出现，立即转换为 runPermissionBoundary，不写入新数据库字段，不出现在新 response，不出现在新 Dev Console，不出现在新 examples，并输出 deprecated 迁移日志。

## 22. 最终定义

> **Waggle 是 CrewBeeLab 面向 Agent-native 产品的通用受控 Agent Harness / Agent Control Plane。它用 AgentPackage 定义产品 Agent 能力，用 ProductIntegration 定义产品接入，用 AgentSession 承载上下文与可操作世界，用 AgentRun 推进一次执行，用 RunPermissionBoundary 表达本次执行的最小权限边界，用 Tool Proxy 治理所有工具调用，用 RunnerWorker、ExecutionEnvironment 与 SandboxProfile 管理运行资源和隔离策略，用 Trace / Audit 让每一次 Agent 行动可解释、可审计、可回放。**

一句话：

> **Waggle 不拥有任何单一产品；Waggle 以 Session 为中心，在 RunPermissionBoundary 内安全运行所有产品的 AgentPackage。**
