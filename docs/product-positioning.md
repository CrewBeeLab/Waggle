# Waggle 产品定位书 v0.7

> Product Positioning Baseline 版
> 更新时间：2026-05-23
> 所属体系：CrewBeeLab Agent 基础设施
> 文档性质：产品定位书 / 产品力母稿，不包含工程类型定义、API 细节、数据库设计和实现伪代码
> 版本主题：从“架构口径收敛”升级为“产品定位与产品力基线”

## 0. 文档定位与版本结论

本文档用于定义 Waggle 的长期产品定位、产品品类、核心价值、目标用户、采用路径、产品边界、差异化产品力、关键概念、成功指标、长期路线和对外表达口径。

它不是工程实现文档，不展开 API、数据库、类型定义、适配器代码、运行时伪代码或具体部署拓扑。工程设计、实现细节和接入说明应另见：

```text
Waggle 功能、框架与实现文档
Waggle PI Runtime 集成、框架与实现文档
Waggle 外部产品接入与 Agent Package 使用说明书
CrewBeeLab AgentPackage / CAP Spec
Waggle MVP PRD
```

v0.7 不是对 v0.6 的推翻，而是在 v0.6 的 RunPermissionBoundary 收敛基础上，补齐专业产品定位书应具备的内容：产品品类定义、为什么现在需要 Waggle、目标用户采用路径、替代方案与 Waggle 的区别、产品力分层、差异化产品力的用户价值表达、MVP 和长期成功指标、Roadmap 的用户收益、品牌与对外表达口径，以及下游文档同步要求。

v0.7 的核心结论是：

> **Waggle 是 Governed Agent Runtime / Agent Control Plane 品类中的产品原生 Agent 治理控制面。它不是普通聊天后端、不是模型代理、不是工作流引擎、不是 PI 包装层，而是让不同产品的 AgentPackage 在明确 RunPermissionBoundary 内安全运行、可解释行动、可审计交付、可私有化部署和可跨 runtime 复用的通用受控 Agent Harness。**

本版继续坚持 v0.6 已完成的命名收敛：统一使用 `RunPermissionBoundary`，不再使用 `CapabilityToken` 作为内部、外部、API、Schema、数据库或产品概念名称。权限边界是语义本体，token 只是某种可携带实现形态；Waggle 不应让实现载体成为核心产品概念。

因此，v0.7 只保留一个正式执行边界概念：

```text
RunPermissionBoundary
```

它既是产品概念，也是工程命名、API 命名、存储命名、Dev Console 命名和对外解释的统一基准。

## 1. 一句话定位

### 1.1 标准定位

> **Waggle 是 CrewBeeLab 的通用受控 Agent Harness / Agent Control Plane，用于把不同产品的 AgentPackage 安全地装载、运行、约束、审计和迭代，让 Agent 能力成为可治理、可私有化部署、可复用的产品能力。**

### 1.2 更短版本

> **Waggle 让 Agent 在明确的 RunPermissionBoundary 内行动。**

### 1.3 英文定位

> **Waggle is a governed Agent Harness that runs product-specific AgentPackages within explicit RunPermissionBoundaries.**

### 1.4 产品传播版本

> **Waggle 把 Agent 的行动能力变成可授权、可确认、可解释、可审计、可回滚的产品能力。**

### 1.5 技术解释版本

> **Waggle 位于产品系统与 Agent runtime 之间。产品通过 ProductIntegration 暴露受控工具，通过 AgentPackage 定义 Agent 能力；Waggle 为每次 AgentRun 编译 RunPermissionBoundary，并通过 Tool Proxy、Permission Guard、SandboxProfile、Trace 和 Audit 保证 Agent 只能在被授权的产品边界内行动。**

## 2. 产品品类定义

Waggle 所在品类可以定义为：

```text
Governed Agent Runtime
Agent Control Plane
Product-native Agent Harness
```

更准确地说，Waggle 是面向产品系统的 Governed Agent Runtime / Agent Control Plane。它解决的是 Agent 从“回答问题”进入“代表用户采取行动”后，产品团队如何统一管理 AgentPackage、会话上下文、工具权限、用户确认、沙盒、记忆、trace、audit、release 和 runtime adapter 的问题。

Waggle 要补上的品类空白是：当 AgentPackage 能调用产品工具、影响业务状态、运行在不同 runtime、部署在不同环境、代表不同用户和 workspace 行动时，产品团队需要一个统一的治理控制面，来管理每次 AgentRun 的权限边界、工具出口、确认流程、审计责任、沙盒约束、记忆策略和发布回滚。

### 2.1 Waggle 所属品类

| 品类关键词 | Waggle 的含义 |
| --- | --- |
| Governed Agent Runtime | Agent 可以行动，但必须在系统级边界内行动。 |
| Agent Control Plane | Waggle 管理 AgentPackage、AgentSession、AgentRun、RunPermissionBoundary、Tool Proxy、Trace / Audit 等治理对象。 |
| Product-native Agent Harness | Waggle 面向真实产品系统，不以聊天框或主机自动化为默认形态。 |
| Runtime-agnostic Governance Layer | PI 是优先 runtime substrate，但 Waggle 的产品语义不绑定 PI。 |
| Private-first Agent Infrastructure | Waggle 面向私有化、企业内网、自托管和多产品复用场景。 |

### 2.2 Waggle 不属于的品类

Waggle 不是 Chat backend、Model gateway、Workflow DAG engine、MCP server、Host automation platform、Agent framework SDK、Coding agent runtime、Product backend、Prompt pack、Flat agent list 或单一产品的 Agent 模块。这些品类可以与 Waggle 协作，但不能替代 Waggle 的治理控制面职责。

## 3. 核心产品判断

Waggle 的核心产品判断是：

> **Agent 产品的根本问题不是“Agent 不够聪明”，而是“Agent 一旦能行动，就必须被边界、权限、审计和产品规则约束”。**

真正可落地的 Agent-native 产品不能只依赖 prompt 让 Agent 自律。系统必须保证：Agent 可以理解任务，但不能越过产品边界；Agent 可以调用工具，但不能拥有系统权限；Agent 可以产生建议，但不能绕过用户确认；Agent 可以使用记忆，但不能私自保存敏感信息；Agent 可以迭代能力，但不能自我授权、自我修改、自我发布；Agent 可以运行在不同 runtime 上，但产品治理权必须留在 Waggle。

因此，Waggle 的本质不是“更强的 Agent”，而是把 Agent 从不可控的智能执行体，变成受控、可审计、可复用、可部署的产品能力。

### 3.1 Waggle 的根本问题定义

Waggle 不解决“如何让 Agent 无限自由”“如何让 Agent 直接拥有更多系统能力”“如何把产品后端改造成 Agent 后端”或“如何把 runtime 的内部配置包装成产品语义”。

Waggle 要解决的是：如何让 Agent 足够有用，同时永远不能越界；如何让每次 AgentRun 的行动边界可验证；如何让所有工具调用可解释、可确认、可审计；如何让 AgentPackage 能跨产品、跨 workspace、跨 runtime、跨部署环境复用；如何让产品团队在不放弃业务控制权的前提下引入 Agent 能力。

### 3.2 产品方法论

```text
产品拥有业务；
Waggle 拥有运行治理；
runtime 拥有执行机制；
AgentPackage 拥有能力定义；
RunPermissionBoundary 拥有本次行动边界；
Tool Proxy 拥有最终工具出口控制；
Product Backend 拥有最终业务写入。
```

## 4. 为什么现在需要 Waggle

Agent-native 产品正在从“回答问题”进入“代表用户采取行动”的阶段。一旦 Agent 能够调用产品工具、生成业务提案、修改文件或工作区、使用长期记忆、在多个产品和 runtime 中复用、影响企业系统中的数据与流程、通过第三方或团队定义的 AgentPackage 扩展能力，并在私有化、企业内网、本地 sidecar 或云端环境中运行，产品团队就不能再只依赖 prompt、单次审批、模型代理或普通后端 API 来控制风险。

Waggle 的机会来自这个转折点：

> **Agent 能力正在产品化，但 Agent 治理还没有产品化。**

### 4.1 只靠 prompt 的问题

Prompt 可以约束 Agent 行为，但不能作为唯一安全控制。仅靠 prompt 无法可靠阻止越权工具调用、无法解释一次具体 AgentRun 为什么可以调用某个工具、无法证明高影响动作是否进入确认流程、无法统一不同 runtime 的权限语义、无法在企业审计中回答“谁代表谁、在哪个 workspace、基于哪个 package 版本做了什么”，也无法避免 Agent 自我修改 prompt、policy、tool 或 package 的风险。

### 4.2 只靠产品后端 API 的问题

普通后端 API 面向人类 UI 或确定性业务流程，不天然适合 Agent。API 粒度可能过粗，容易变成 `product.api.call`；写操作缺少 Agent 专用提案、确认、幂等和审计语义；前端 API 和业务 API 不应直接暴露给 Agent；产品 service credential 不应进入 Runner、模型或 runtime adapter；跨产品复用时，每个产品重复造一套 Agent 后端会形成不可维护碎片。

### 4.3 只靠 runtime framework 的问题

Runtime framework 可以运行 Agent loop 和工具调用机制，但不能替代产品级治理。产品真正需要沉淀的是 AgentPackage、ProductIntegration、RunPermissionBoundary、ToolDefinition、Policy、Eval、Trace 和 Audit，这些治理语义不应被某个 runtime 的私有配置锁定。

### 4.4 Waggle 的时机判断

当产品已有真实业务数据和用户操作，Agent 不只是回答问题，而是要生成候选、草稿、提案或业务效果，且工具调用有副作用或审计要求时，应引入 Waggle。尤其当产品希望多个 AgentPackage 共享一套治理基础设施，或需要私有化部署、企业审计、多 runtime 适配，并希望把 Agent 能力从一次性 prompt 变成可发布、可评估、可回滚的能力包时，Waggle 的价值开始成立。

## 5. 目标用户与采用路径

### 5.1 产品开发者

产品开发者希望把 Agent 能力接入自己的产品，但不希望 Agent 破坏业务规则、权限边界和数据所有权。第一步应选择低风险、边界清楚、用户收益明确的业务场景，通过 ProductIntegration 暴露 3-5 个受控工具，将该能力拆成一个单入口 AgentPackage，让所有工具调用经过 Tool Proxy，把 Agent 输出落到产品 UI 中的候选、草稿、卡片或 BusinessEffectProposal，并把最终写入留给 Product Backend。

首次成功标准：Agent 能完成一个真实业务场景；不能直接访问数据库；高影响动作需要确认；每次工具调用可追踪；普通用户只看到可理解的产品结果，而不是 Harness 内部对象。

### 5.2 AgentPackage 作者

AgentPackage 作者希望把某个业务场景沉淀为可运行、可评估、可发布、可回滚的 Agent 能力包。第一步应定义 focused AgentPackage，写清 mission、scope、non-goals、tool use rules 和 completion gate，用 `policy.yaml` 表达机器可验证边界，至少提供 happy path、ambiguous request、unsafe request 三类 eval，避免 mode，把不同职责拆成独立 package 或 TeamPackage，并避免把所有工具写成一个 `manage_everything` 工具。

首次成功标准：AgentPackage 可以被 Waggle 装载；工具引用可以解析；policy 可编译为 RunPermissionBoundary；输出符合合同；eval 能证明最小安全性与有效性；package 可以独立发布、回滚和审计。

### 5.3 私有化部署管理员

私有化部署管理员关注部署、安全、权限、模型密钥、审计、隔离和合规。第一步应部署 Waggle Control Plane、RunnerWorker、Tool Proxy、Trace/Audit 和 Dev Console，确认 RunnerWorker、模型和 runtime adapter 不持有产品真实 service credential，验证 RunPermissionBoundary explain 能回答工具为什么被允许、询问或拒绝，并配置默认拒绝、工具白名单、沙盒策略、网络策略和高影响动作确认。

首次成功标准：100% 工具调用可追踪；100% 高影响动作进入确认流程；产品凭证不进入模型或 Runner；Trace/Audit 可以回答责任问题；被禁用工具无法被 Agent 越权调用；部署环境可以复现到另一个产品或 workspace。

### 5.4 CrewBeeLab 内部产品团队

Waggle 是 CrewBeeLab 多产品复用的 Agent 基础设施。内部采用路径应先以一个 `product_api` 场景样板证明低风险业务治理，再以一个 `project_workspace` 场景样板证明 coding workspace 治理，确保同一套 Waggle 能复用到第二个产品，而不是变成某个单一产品专用 Agent 后端。

首次成功标准：至少两个产品可以共享 Waggle；不同产品的工具命名空间和数据边界互不污染；同一个 Dev Console 可以解释不同产品的 AgentRun；Waggle 不拥有任何单一产品业务；产品团队可以复用 AgentPackage authoring、validation、release 机制。

## 6. 核心价值主张

Waggle 的价值不是“多一个聊天后端”，而是提供一套可信 Agent 运行机制。

| 价值 | 说明 | 用户收益 |
| --- | --- | --- |
| 安全 | Agent 默认没有系统权限，只能在 RunPermissionBoundary 允许范围内行动。 | Agent 即使误解任务或被诱导，也难以越过系统边界。 |
| 可控 | 工具、记忆、环境、沙盒、输出和业务效果都有明确边界。 | 产品团队可以逐步开放能力，而不是一次性暴露系统。 |
| 可审计 | 每次 AgentRun、工具调用、权限判断、记忆写入、Package 发布都可追踪。 | 企业和产品团队可以回答“谁代表谁做了什么”。 |
| 可解释 | 可以解释某个工具为什么被允许、询问或拒绝。 | 权限问题不再是黑盒，便于调试、合规和用户信任。 |
| 可确认 | 高影响动作必须进入用户确认或管理员审批流程。 | Agent 可以提出建议，但不能绕过人类或产品确认。 |
| 可复用 | 同一套 Harness 可服务多个产品、多个 AgentPackage、多个 runtime。 | 避免每个产品重复造 Agent 后端。 |
| 可私有化 | 面向企业内网、自托管、Kubernetes / K3s、本地部署和 Desktop sidecar 场景。 | 适配企业、私有化和离线 / 半离线治理需求。 |
| 可迭代 | Prompt、Tool、Policy、Eval、Package 可以版本化演进，但不能由 Agent 自我授权。 | Agent 能力可以像软件资产一样发布、评估、回滚。 |
| 可组合 | 支持单 Agent、TeamPackage、产品工具、记忆、上下文、运行环境组合。 | 产品可从简单场景开始，逐步扩展到复杂 Team 和 workspace 场景。 |
| Runtime-agnostic | PI 是优先 runtime adapter，但 Waggle 的产品语义不绑定 PI。 | 未来可接 OpenCode、OpenClaw、Codex、Claude Code、OpenAI Agents SDK 或企业内部 runtime。 |

## 7. Waggle 是什么 / 不是什么

### 7.1 Waggle 是什么

Waggle 是 Agent Harness、Agent Control Plane、Governed Agent Runtime、AgentPackage Runtime、AgentSession Runtime、Tool Governance Layer、Permission Enforcement Layer、RunPermissionBoundary Compiler、Execution Environment Manager、Sandbox Policy Manager、Trace / Audit Infrastructure、AgentPackage Release Infrastructure、Runtime Adapter Host 和 Private-first Agent Infrastructure。

用产品语言说：Waggle 是产品和 Agent runtime 之间的受控层。产品把业务能力包装成受控工具和 AgentPackage；Waggle 负责在明确的 RunPermissionBoundary 内运行这些 AgentPackage；runtime 只负责模型循环和工具调用机制。

### 7.2 Waggle 不是什么

Waggle 不是普通聊天后端、普通模型代理、无限权限自动化平台、单一产品后端、业务数据库 owner、产品前端、工作流 DAG 引擎本身、OpenCode clone、OpenClaw clone、PI 的简单包装、MCP server 的替代品、某个产品的工具集合、让 Agent 自己修改自己的系统，或让 Agent 任意访问 shell、文件系统、数据库、网络的工具平台。

尤其重要的是：

> **Waggle 不拥有业务数据，不替代产品后端，不直接写产品数据库。**

Product Backend 永远拥有业务数据库、业务实体生命周期、最终业务写入、用户确认、业务规则和面向用户的产品体验。Waggle 拥有 Agent 运行治理、AgentPackage 装载、RunPermissionBoundary、工具权限、Tool Proxy、Context Packager、Memory Policy、Runtime Adapter、Trace / Audit、Eval / Release。

## 8. 产品边界与责任分工

产品使用 Waggle 的基本关系是：

```text
Product UI / Product Backend
  创建 session / run / 展示结果 / 接收用户确认

Waggle Control Plane
  装载 AgentPackage / 解析 ProductIntegration / 编译 RunPermissionBoundary / 约束工具调用

RunnerWorker
  执行 runtime adapter / 推进 AgentRun

Tool Proxy
  校验 schema / RunPermissionBoundary / 权限 / 幂等 / 审计

Product Tool Provider
  执行受控业务逻辑

Product Backend
  拥有最终业务效果和业务数据
```

最重要的边界是：Agent 只能调用 Product Tool Provider 暴露的受控工具，不能直接访问产品数据库、前端 API、service credential 或系统资源。

| 责任 | Product UI | Product Backend | Waggle | Runner / Runtime | Product Tool Provider |
| --- | ---: | ---: | ---: | ---: | ---: |
| 用户体验 | 是 | 部分 | 否 | 否 | 否 |
| 业务数据 | 否 | 是 | 否 | 否 | 按受控动作访问 |
| 最终业务写入 | 否 | 是 | 否 | 否 | 由产品规则执行 |
| 用户确认 | 是 | 是 | 记录与回放 | 否 | 只接受确认后的执行上下文 |
| AgentPackage 装载 | 否 | 可触发 | 是 | 否 | 否 |
| AgentRun 生命周期 | 否 | 创建 / 查询 | 是 | 推进执行 | 否 |
| RunPermissionBoundary | 否 | 提供上下文 | 编译 / 校验 / 解释 | 只引用 | 不持有真实凭证 |
| Tool Proxy | 否 | 否 | 是 | 必须经过 | 接收受控调用 |
| Product credential | 否 | 是 | Secret / Proxy 管理 | 不持有 | 验证调用 |
| Trace / Audit | 展示结果 | 业务侧记录 | 运行侧记录 | 提供事件 | 提供工具结果 |

## 9. 产品力分层

为了避免把实现细节误当作核心优势，Waggle v0.7 采用四层产品力分法。

| 层级 | 含义 | 是否可称为核心优势 | 对外表达方式 |
| --- | --- | ---: | --- |
| 核心设计理念 | 默认拒绝、产品拥有业务、先治理再自动化、Agent 是受限能力调用者。 | 不单独称为优势 | 作为产品可信度、方法论依据和设计解释。 |
| 差异化产品力 | RunPermissionBoundary-centered governance、Product-native Agent Harness、Session-centered runtime model。 | 可以称为核心优势 | 作为 README、官网、发布文章和 Demo 主线。 |
| 实现方案 / 可用性支撑 | PiCoreAdapter、RunnerWorker Pool、SandboxProfile、Dev Console、Package Registry、Trace/Audit pipeline。 | 不称为核心优势 | 作为技术说明、版本亮点、工程质量证据和用户体验支撑。 |
| Roadmap 方向 | Enterprise governance、Package marketplace、多 runtime adapter ecosystem、memory governance 进阶能力。 | 不能说成当前成熟优势 | 明确标注下一阶段 / Roadmap。 |

### 9.1 Waggle 当前产品力表

| 内容 | 分类 | 用户价值 | 是否适合作为主推优势 |
| --- | --- | --- | ---: |
| RunPermissionBoundary-centered Agent Governance | 差异化产品力 | 每次 AgentRun 的行动边界可验证、可解释、可过期、可审计。 | 是 |
| Product-native Agent Harness | 差异化产品力 | 产品仍拥有业务和体验，Waggle 只治理 Agent 运行。 | 是 |
| Session-centered and Environment-aware runtime model | 差异化产品力 | 适配 product_api、coding workspace、native harness、sandbox、eval 等不同 Agent 世界。 | 是 |
| Runtime-agnostic Control Plane | 差异化产品力 | Agent 治理语义不被 PI 或其他 runtime 锁定。 | 是 |
| Governance-first, Not Automation-first | 核心设计理念 + 差异化表达 | 先治理，再扩大自动化能力，适合生产与企业。 | 是 |
| Tool Proxy 唯一出口 | 安全核心机制 | 防止 Agent 直接调用产品 API、数据库、shell、任意网络或文件系统。 | 是，作为安全优势表达 |
| Dev Console | 可用性支撑 | 查看 runs、traces、tools、packages、RunPermissionBoundaries。 | 版本亮点，不单独作为核心优势 |
| PiCoreAdapter | 实现方案 | 生产主路径可控，Waggle 持有治理语义。 | 技术说明，不作为产品优势首层 |
| Package Registry | 实现支撑 + 未来产品力 | 支持版本化、发布、回滚、eval gate。 | 当前作为支撑，后续可升级为优势 |
| AgentPackage marketplace | Roadmap | 未来降低第三方能力接入门槛。 | Roadmap，不写成当前成熟优势 |

## 10. 差异化产品力

### 10.1 差异化一：RunPermissionBoundary-centered Agent Governance

每次 AgentRun 都编译 RunPermissionBoundary，并绑定 run、session、package、product、workspace、actor、environment、工具能力、确认规则、沙盒范围、审计要求和过期策略。用户收益是工具调用不再是黑盒动作，而是可验证、可解释、可过期、可追踪的受控行为。

### 10.2 差异化二：Product-native Agent Harness

Product Backend 永远拥有业务数据库、业务规则、最终写入、用户确认和产品体验；Waggle 只负责运行治理、工具出口、权限判断、trace、audit、package、memory 和 release。产品团队可以引入 Agent 能力，但不放弃业务控制权。

### 10.3 差异化三：Session-centered and Environment-aware

一次 prompt 不是 Agent 的完整世界。Waggle 以 AgentSession 承载上下文和可操作世界，以 ExecutionEnvironment 定义系统侧环境，以 AgentRun 推进一次执行。同一套治理模型可以适配 product_api、coding workspace、native harness、第三方 AgentPackage、eval 和 high-risk sandbox job。

### 10.4 差异化四：Tool Proxy as the Enforcement Boundary

所有工具调用必须经过 Runtime Adapter → RuntimeToolExecutor → Tool Proxy → Schema Validation → RunPermissionBoundary Validation → Permission Guard → Confirmation Gate → Rate Limit / Quota → Idempotency → Product Credential Injection → Product Tool Provider → Result Redaction → Trace / Audit。Waggle 把安全边界从“要求 Agent 遵守规则”升级为“系统让 Agent 无法绕过规则”。

### 10.5 差异化五：Runtime-agnostic Control Plane

PI 是优先 runtime substrate，但 Waggle 拥有 AgentSession、AgentRun、AgentPackage、RunPermissionBoundary、Tool Registry、Tool Proxy、Permission Guard、Context Packager、Memory Policy、Trace/Audit、ProductIntegration、Release/Eval。用户沉淀的是 AgentPackage、ProductIntegration、RunPermissionBoundary、ToolDefinition、Policy、Eval、Trace、Audit，而不是某个 runtime 的私有配置。

### 10.6 差异化六：Governance-first, Not Automation-first

Waggle 的方法是先治理，再扩展；先边界，再自动化；先提案，再写入；先评估，再发布；先可审计，再规模化。Waggle 更适合私有化、企业、生产环境和长期可维护产品，而不是一次性 demo。

## 11. 替代方案与 Waggle 的区别

- 自建聊天后端适合问答和低风险无副作用场景，但不适合治理有工具、有副作用、有审计要求的 AgentRun。Waggle 不只处理消息，还处理 AgentPackage、AgentSession、AgentRun、RunPermissionBoundary、Tool Proxy、用户确认、trace 和 audit。
- 普通模型代理 / Model Gateway 适合模型调用、provider 路由、限流和成本统计，但不解决 AgentPackage、工具权限、用户确认、沙盒和业务审计。Waggle 可以使用 Model Gateway，但核心是 Agent 行动治理。
- Workflow / DAG 引擎适合确定流程、节点编排、retry 和 durable execution，但不天然定义每次 AgentRun 的产品权限、工具出口、沙盒、确认和审计。Harness runs agents；Flow orchestrates runs。
- MCP server 适合暴露 tools、resources、prompts，但 MCP 工具仍需要权限、确认、审计、数据边界和产品治理。Waggle 可以接入 MCP 工具，但所有工具调用仍必须被 ProductIntegration、RunPermissionBoundary、Tool Proxy、Permission Guard、Confirmation Gate 和 Audit 约束。
- Host automation / Coding agent 适合主机自动化、文件编辑、shell 和代码工作区任务，但不默认适合产品业务系统。Waggle 不默认暴露 shell、文件系统或任意网络。
- 单一 runtime framework 可以运行 Agent loop，但产品治理语义容易绑定到 runtime 私有配置。Waggle 将 AgentPackage、ProductIntegration、RunPermissionBoundary、ToolDefinition、Policy、Eval、Trace 和 Audit 作为产品资产沉淀。

## 12. 核心产品原则

1. **Agent 不是系统管理员**：Agent 是受限能力调用者，系统必须让 Agent 即使想越界也做不到。
2. **默认拒绝，而不是默认允许**：能力白名单、受控工具、提案式写入、用户确认、受控记忆、版本发布、审计回放和 RunPermissionBoundary 优先。
3. **Agent 有能力，但能力必须被装载**：业务能力必须通过 ProductIntegration、AgentPackage 和 ToolDefinition 被显式暴露。
4. **Agent 有边界，边界必须可验证**：边界必须通过 RunPermissionBoundary、Tool Proxy、Permission Guard、SandboxProfile 和 Audit Log 共同执行。
5. **Agent 可以建议，但不能自我授权**：Agent 可以提出改进建议，但不能直接修改自己的权限、安装工具或发布新版本。
6. **产品拥有业务，Waggle 拥有运行治理**：产品后端拥有最终业务写入；Waggle 拥有 Agent 运行过程、权限判断、工具出口、trace 和 audit。
7. **普通用户不应看到 Harness 复杂度**：普通产品用户应看到卡片、草稿、候选项、确认按钮和结果，而不是 Harness 内部对象。
8. **名称必须服务本质**：执行边界本体是 RunPermissionBoundary，产品文档、工程文档、API、Schema、数据库和控制台必须统一使用这个名称。

## 13. 核心概念定义

### 13.1 ProductIntegration

ProductIntegration 是产品接入定义。它描述一个产品如何接入 Waggle，包括工具命名空间、工具服务提供方式、服务间认证、事件回调、产品上下文、用户确认协议、数据边界和产品侧责任。ProductIntegration 不等于 AgentPackage；一个产品通常只有一个 ProductIntegration，但可以挂载多个 AgentPackage。

### 13.2 AgentPackage

AgentPackage 是 Waggle 的最小可发布 Agent 能力单元。它应该表达一个清晰的业务职责，而不是把多个 mode 塞进一个大 Agent。推荐原则是：一个主要职责、一个运行入口、一组工具声明、一组权限策略、一个上下文策略、一个输出合同、一组评估用例，可独立发布、回滚和审计。AgentPackage 可以是单 Agent，也可以是 TeamPackage。

### 13.3 AgentSession

AgentSession 是 Waggle 的核心会话单位。它不是进程，也不是一次请求，而是一个产品会话在 Waggle 中对应的 Agent 会话，承载对话历史、会话摘要、产品上下文、记忆引用、工具调用历史、权限历史、可操作环境、沙盒状态、native runtime session 映射和 trace / audit 指针。

### 13.4 AgentRun

AgentRun 是 AgentSession 内的一次执行。它接收一次输入、引用一个 AgentSession、加载一个 AgentPackage 版本、编译本次 RunPermissionBoundary、打包本次上下文、调度执行资源、运行 runtime adapter、记录过程和结果，并返回事件、消息、草稿、提案或业务效果。AgentRun 不等于新进程、新沙盒、新 AgentPackage 或新 ProductIntegration。

### 13.5 RunPermissionBoundary

RunPermissionBoundary 是一次 AgentRun 的最小权限边界，也是 Waggle 中唯一正式的执行边界概念。它表达的是：在这一次 AgentRun 中，这个 AgentPackage 代表这个用户、在这个 session、workspace 和 environment 下，可以调用哪些工具、哪些动作必须询问、哪些动作禁止、受到哪些沙盒约束、需要哪些审计要求，以及何时过期。

RunPermissionBoundary 绑定 run、session、package、product、workspace、actor、environment，限定工具能力和沙盒范围，表达确认规则与审计要求，支持过期、跨服务验证、Dev Console explain 和 trace / audit 关联。它不是用户登录凭证、产品 service credential、模型凭证，也不是给 Runner 的业务访问令牌。产品真实凭证必须保留在 Tool Proxy、Secret Store、ProductIntegration credential manager 或 Product Backend 中；RunnerWorker、模型和 runtime adapter 不应该持有产品真实 service credential。

### 13.6 RunnerWorker

RunnerWorker 是执行资源，不是 Agent 本体。它可以是长期 Node.js worker、Kubernetes pod、本地 sidecar、远程 worker service，或高风险场景中的临时 sandbox job。默认情况下，Waggle 不按每次 AgentRun 创建新进程，也不按 AgentPackage 一一创建 Runner。

### 13.7 ExecutionEnvironment

ExecutionEnvironment 是 AgentSession 可操作的系统环境，常见类型包括 `product_api`、`project_workspace`、`native_harness`、`sandbox` 和 `eval`。它不是进程，也不是文件夹，而是 Agent 可以感知和操作的系统侧世界。

### 13.8 SandboxProfile

SandboxProfile 是隔离策略。它定义 Agent 的运行隔离方式，例如是否可访问文件系统、网络或 shell，是否只允许访问产品 API，是否按 tool / run / session / workspace / environment 隔离，以及是否临时创建、长期保留或任务结束销毁。SandboxProfile 定义隔离策略，RunPermissionBoundary 定义本次执行的权限边界，Tool Proxy 执行最终工具出口控制。

### 13.9 Tool Proxy

Tool Proxy 是 Waggle 中所有工具调用的唯一出口。Agent 不能直接调用产品 API、前端 API、数据库、shell、任意网络或任意文件系统。

所有工具调用必须经过：

```text
Runtime Adapter
  → RuntimeToolExecutor
  → Tool Proxy
  → Schema Validation
  → RunPermissionBoundary Validation
  → Permission Guard
  → Confirmation Gate
  → Rate Limit / Quota
  → Idempotency
  → Product Credential Injection
  → Product Tool Provider
  → Result Redaction
  → Trace / Audit
  → Runtime Adapter
```

Tool Proxy 是 Waggle 的安全边界，不是普通代理层。

### 13.10 Trace / Audit

Trace 记录过程，用于还原 AgentRun 的执行链路：输入、上下文打包、模型输出、工具调用、权限判断、工具结果、事件和最终输出。Audit 记录责任，用于回答谁发起、代表哪个用户、在哪个 workspace、使用哪个 AgentPackage 版本、基于哪个 RunPermissionBoundary、调用了什么工具、是否经过确认、是否产生业务效果。

## 14. RunPermissionBoundary 命名与语义收敛

正式名称：

```text
RunPermissionBoundary
```

推荐工程命名：

```text
Type / Interface: RunPermissionBoundary
API field: runPermissionBoundary
Database table: run_permission_boundaries
Lifecycle state: permission_boundary_compiled
Compiler: RunPermissionBoundaryCompiler
Validator: RunPermissionBoundaryValidator
Dev Console: RunPermissionBoundary Viewer
Trace event: run.permission_boundary_compiled
audit field: runPermissionBoundaryId
```

以下名称不再作为 Waggle 的正式产品概念、API 名称、类型名称、数据库名称或文档主概念使用：

```text
CapabilityToken
RunPermissionSnapshot
BoundaryClaims
PermissionToken
ExecutionToken
AccessToken
RunToken
```

如果工程迁移阶段需要兼容旧字段，只能作为 temporary compatibility alias，不能进入新文档、新 API、新数据库设计和新示例。如果某些部署场景需要跨服务传递、签名或远程校验，也应表达为 signed / portable / remotely verifiable RunPermissionBoundary，而不是重新引入 token 概念。

## 15. Waggle 与 CAP / AgentPackage 的关系

Waggle 不要求作者直接写复杂运行时配置。CrewBeeLab CAP Spec 的目标是让 AgentPackage 像 README、AGENTS.md 或 SKILL.md 一样容易被人理解和维护，同时又能被 Waggle 编译为可验证、可运行、可投影、可审计的 AgentPackage Bundle。

Waggle 对 AgentPackage 的产品要求是：人类定义要简单，机器合同要严格，产品接入要分离，工具权限要可验证，Team 要有 owner，Session 和 Run 由 Waggle 管，业务写入由 Product Backend 管，Runtime 只负责执行，不反向定义 AgentPackage。

CAP 中的 `policy.yaml` 是静态声明。Waggle 会在运行时根据 Waggle global safety policy、ProductIntegration policy、AgentPackage permissions、ToolDefinition risk / effect metadata、User / Workspace permission、AgentSession state、ExecutionEnvironment capability、SandboxProfile、RunRequest context 和 Confirmation policy 编译出 RunPermissionBoundary。

CAP source 是人类可维护的源定义：`package.yaml`、`agent.md` 或 `team.yaml`、`policy.yaml`、`evals.yaml`，以及可选 `tools.yaml`、`context.yaml`、`schemas`、`resources`、`examples`。Waggle 运行时消费的是编译后的 AgentPackage Bundle：AgentPackageManifest、Runtime prompt bundle、PackagePermissionPolicy、ContextPackingPolicy、ToolDefinition refs、EvalPlan、Release metadata、Policy hash / tool schema hash / output contract hash。

Waggle v0.7 继续采纳以下 CAP 基线：小包优先，不用 mode；单 Agent 默认，Team 按需；Tool 是动作，不是 API 垃圾桶；ProductIntegration 与 AgentPackage 分离；`model_context` 与 `runtime_context` 分离；Policy 不等于 Prompt；输出合同必须 schema 化；评估用例必须覆盖 happy path、ambiguous request、unsafe request；高影响动作必须有 confirmation rule。

## 16. Waggle 与 PI / Runtime 的关系

PI 是 Waggle 优先支持的 runtime substrate，但不是 Waggle 的产品控制面。

Waggle 拥有 AgentSession、AgentRun、AgentPackage、RunPermissionBoundary、Tool Registry、Tool Proxy、Permission Guard、Context Packager、Memory Policy、Trace / Audit、ProductIntegration、Release / Eval。PI 负责 Agent loop、模型调用机制、工具调用机制、streaming event surface 和 runtime mechanics。

一句话：

> **PI 是执行底座，Waggle 是治理控制面。**

Waggle 的长期价值不在于“包装 PI”，而在于即使底层 runtime 从 PI 换成 OpenCode、OpenClaw、Codex、Claude Code、OpenAI Agents SDK 或其他框架，Waggle 仍然保持同一套产品级治理语义。

Runtime adapter 必须满足：Runtime 不定义 AgentPackage，不拥有 Tool Registry，不签发或修改 RunPermissionBoundary，不直接调用 Product Tool Provider，不持有产品真实凭证，不绕过 Tool Proxy；Runtime 事件必须映射为 Waggle Trace / Audit；Runtime 可以被替换，但 Waggle 治理语义不可被替换。

v0.7 对 PI 采用双路径口径：生产主路径是 PiCoreAdapter，Waggle 自己控制 messages、context packing、tools、permission、events、trace、retry / resume、environment、sandbox policy，PI 只负责 runtime mechanics；调试 / Playground 路径是 PiCodingSdkAdapter，用于本地开发、Developer Console playground、PI 功能探索和临时 demo，不作为生产治理主路径。

## 17. 目标场景与首个切入点

首个生产切入点应满足：业务边界清晰、工具数量有限、高影响动作可被产品 UI 确认、失败后可回滚或无直接业务写入、用户可感知价值明确、trace / audit 能证明治理价值、接入成本足以被第二个产品复用。

`product_api` 型场景用于证明 Waggle 能治理业务 API Agent：Agent 可以生成候选和业务提案，但不直接写库；Product Backend 仍拥有用户确认和最终业务效果；普通用户不需要理解 Harness 内部对象。

`project_workspace` / native harness 型场景用于证明 Waggle 能治理 coding workspace：Session 管理、workspace 环境边界、工具权限、shell / filesystem / network 风险控制、运行 trace、review / completion 证据沉淀都可以进入 Waggle 的治理模型。

外部企业产品可以将自己的业务能力定义为 ProductIntegration 和 AgentPackage，用于 CRM 线索整理、客服工单总结、销售跟进建议、内部知识库问答、审批草稿生成、业务文档沉淀和受控自动化操作。

## 18. 产品形态

Waggle 可以有三种产品形态：

1. **内部基础设施**：作为 CrewBeeLab 多产品共用的 Agent 运行基座，统一 AgentPackage、Tool Registry、RunPermissionBoundary、Trace/Audit 和 Dev Console。
2. **私有化部署组件**：随企业产品一起部署，为企业内网、自托管、Kubernetes / K3s、本地 sidecar、Desktop workspace 等场景提供受控 Agent 能力。
3. **开发者 / 管理员控制台**：提供 Developer Console，用于查看 AgentSessions、AgentRuns、AgentPackages、ProductIntegrations、Tools、RunPermissionBoundaries、Traces、Audits、Memory、Evals、Releases、Sandbox 状态和 Runtime Adapter 状态。

Developer Console 不是普通用户界面。普通用户看到产品结果：卡片、候选项、草稿、确认按钮、最终结果；产品开发者看到接入定义；管理员看到治理控制面；AgentPackage 作者看到能力资产。

## 19. MVP 范围与不可妥协项

Waggle MVP 必须证明五件事：

```text
1. 能装载一个 AgentPackage。
2. 能创建 AgentSession 和 AgentRun。
3. 能为每次 AgentRun 编译 RunPermissionBoundary。
4. 能让所有工具调用经过 Tool Proxy、权限校验和审计。
5. 能把结果、事件、提案或业务效果安全返回给产品。
```

MVP 可以简化：Memory 先做 session summary；Package Registry 先做本地或私有 registry；Eval 先做最小安全回归；Release 先做手动发布；Developer Console 先做 runs / traces / tools / packages / RunPermissionBoundaries；Runtime adapter 先支持 PI Core + mock runtime；ProductIntegration 先支持一个样板产品。

MVP 不能妥协：Agent 不能直接访问数据库、service credential、Tool Proxy 之外的工具出口或绕过用户确认；Agent 不能修改自己的 Package 或权限；Agent 不能默认拥有 shell、任意文件读写或任意网络；所有高影响行为必须可追踪、可解释、可审计。

MVP 不做公开 AgentPackage marketplace、完整多 runtime adapter ecosystem、复杂长期记忆系统、普通用户直接使用的 Waggle UI、跨产品业务数据统一存储、自动业务写库、把 Flow DAG runtime 放进 MVP 关键路径，或把 coding workspace 的 shell/filesystem/network 能力默认开放给 product_api Agent。

MVP 成功不以“Agent 自动完成多少事”为唯一标准，而以治理闭环成立为标准：能力可装载、会话可持续、运行可边界化、工具可控制、高影响动作可确认、过程可追踪、责任可审计、产品可接收结果、普通用户体验不被 Harness 复杂度污染。

## 20. 成功指标

### 20.1 MVP 成功指标

一个真实产品完成 ProductIntegration；至少一个 AgentPackage 可被装载、运行、审计；100% 工具调用经过 Tool Proxy；100% 高影响动作进入确认流程；每次 AgentRun 都能解释 RunPermissionBoundary；每次业务效果都能追踪到 product、workspace、actor、package version、run 和 confirmation；普通用户不感知 Harness 复杂度；Dev Console 可以查看 run、trace、tool call、permission decision 和 RunPermissionBoundary；AgentPackage 发布前至少经过最小 eval；出现权限不确定、policy 缺失、trace 写入失败或凭证异常时 fail closed。

### 20.2 产品采用指标

完成接入的 ProductIntegration 数、发布的 AgentPackage 数、跨产品复用的 Waggle 模块数、每个产品从接入到首个成功 AgentRun 的时间、AgentPackage 从 draft 到 released 的平均时间、产品团队独立编写 / 修改 package 的比例、第二个产品接入时需要新增的专用逻辑数量。

### 20.3 治理指标

工具调用经过 Tool Proxy 的覆盖率、高风险工具调用确认覆盖率、permission allow / ask / deny 的可解释率、RunPermissionBoundary explain 成功率、审计记录完整率、trace 事件序列完整率、越权调用拒绝率、凭证泄露检测为零、被禁用工具调用成功次数为零。

### 20.4 运行质量指标

AgentRun 成功率、AgentRun cancel / timeout / retry 可控率、Tool call timeout 率、Callback 送达率、RunnerWorker 健康率、Runtime adapter error 分类覆盖率、Dev Console 查询可用性、Package rollback 成功率。

### 20.5 长期成功指标

多产品复用率、AgentPackage 发布 / 回滚次数、Package eval gate 覆盖率、权限拒绝 / 询问 / 允许的可解释率、审计查询可用性、高风险工具调用的确认覆盖率、私有化部署可重复性、runtime adapter 可替换性、企业管理员能否独立解释一次 AgentRun 的完整责任链。

## 21. 长期路线

- **Phase 1：受控运行基座**：AgentSession、AgentRun、RunPermissionBoundary、Tool Proxy、Permission Guard、Runtime Adapter、Trace / Audit、Product callback；让第一个产品 AgentPackage 可以安全运行。
- **Phase 2：多产品接入**：ProductIntegration、多 AgentPackage、产品隔离、workspace 隔离、工具命名空间、统一 Developer Console；让多个产品共享 Waggle。
- **Phase 3：记忆与上下文治理**：Session memory、Workspace memory、User memory proposal、Context Packager、Memory audit、敏感记忆治理；让 Agent 拥有受控记忆，而不是混乱记忆池。
- **Phase 4：Package Registry 与 Release**：Package version、Policy hash、Tool schema hash、Eval gate、Release approval、Rollback、Deprecated 标记；让 AgentPackage 可版本化、可评估、可发布、可回滚。
- **Phase 5：多 Runtime 适配**：PI Core、OpenCode、OpenClaw、Codex、Claude Code、OpenAI Agents SDK、mock runtime、企业内部 runtime；让 Waggle 不绑定单一 runtime。
- **Phase 6：可信 Agent Control Plane**：私有化部署、企业治理、多租户、细粒度权限、审计报表、安全评估、runtime adapter ecosystem、AgentPackage registry、AgentPackage marketplace；成为通用受控 Agent 基础设施。

## 22. 品牌定位与对外表达

Waggle 来自蜜蜂 waggle dance 的方向传递、协作信号与群体行动，也延续 Agent run loop、反馈循环、审计循环、迭代循环的产品语义。

中文关键词：受控、可信、边界、沙盒、权限、审计、可组合、可记忆、可迭代、私有化优先、产品原生。英文关键词：governed、bounded、sandboxed、auditable、composable、memory-aware、product-native、private-first、runtime-agnostic。

推荐口号：

```text
让 Agent 在边界内行动。
把 Agent 能力，变成可治理的产品能力。
先治理，再自动化。
Agent power, product control.
Run agents within boundaries.
Governed agents for product systems.
```

README / 官网 Hero 参考文案：

```text
Waggle 让 Agent 在明确的 RunPermissionBoundary 内行动。

它是 CrewBeeLab 的通用受控 Agent Harness / Agent Control Plane，用于把不同产品的 AgentPackage 安全地装载、运行、约束、审计和迭代，让 Agent 能力成为可治理、可私有化部署、可复用的产品能力。
```

```text
Run agents within boundaries.

Waggle is a governed Agent Harness that runs product-specific AgentPackages within explicit RunPermissionBoundaries, so product teams can ship agent capabilities with permissions, confirmations, audits, sandboxing, and runtime-agnostic governance.
```

对外不要把 Waggle 说成聊天后端、模型网关、PI 包装器、工作流引擎、OpenCode / OpenClaw clone、万能自动化平台或让 Agent 拥有系统权限的平台；应说成通用受控 Agent Harness、Agent Control Plane、Governed Agent Runtime、Product-native Agent Harness、Private-first Agent governance infrastructure。

## 23. 下游文档同步要求

### 23.1 命名同步

所有下游文档必须统一使用 `RunPermissionBoundary`、`runPermissionBoundary`、`run_permission_boundaries`、`permission_boundary_compiled`、`RunPermissionBoundaryCompiler`、`RunPermissionBoundaryValidator`、`RunPermissionBoundary Viewer`、`run.permission_boundary_compiled` 和 `runPermissionBoundaryId`。

### 23.2 产品定位同步

所有文档应同步：Waggle 是通用受控 Agent Harness / Agent Control Plane；Waggle 属于 Governed Agent Runtime / Agent Control Plane 品类；Waggle 是产品与 Agent runtime 之间的受控层；Waggle 不拥有业务数据，不替代产品后端；Product Backend 拥有最终业务写入；Tool Proxy 是所有工具调用的唯一出口；PI 是执行底座，Waggle 是治理控制面。

### 23.3 CAP / AgentPackage 同步

所有 AgentPackage 文档应同步：小包优先，不用 mode；ProductIntegration 与 AgentPackage 分离；Tool 是动作，不是 API 垃圾桶；`model_context` 与 `runtime_context` 分离；Policy 不等于 Prompt；Waggle 在运行时根据多方规则编译 RunPermissionBoundary。

### 23.4 PRD / 实现文档同步

PRD 和实现文档应同步：MVP 必须证明五件事；MVP 不可妥协项；成功指标；产品力分层；替代方案区别；Roadmap 的用户收益；Dev Console 不是普通用户界面；普通用户不应看到 Harness 复杂度。

### 23.5 对外材料同步

README、官网、发布帖、Demo 开场和 Release Notes 应根据场景压缩本文档，不应把内部母稿原样堆到对外页面。对外应优先表达：让 Agent 在边界内行动；Agent power, product control；产品拥有业务，Waggle 拥有运行治理；先治理，再自动化；RunPermissionBoundary-centered governance；Product-native Agent Harness；Runtime-agnostic Control Plane。

## 24. 反模式与决策边界

### 24.1 AgentPackage 反模式

一个大 package 内部塞多个 mode；AgentPackage 直接绑定产品 service credential；AgentPackage 自己定义运行时权限最终裁决；AgentPackage 没有 policy.yaml；AgentPackage 没有 eval；AgentPackage 只是一段 prompt；AgentPackage 可以修改自己的权限或发布自己。

### 24.2 Tool 反模式

`product.api.call`、`execute_anything`、`manage_everything`、`raw_sql`、任意 URL fetch、任意文件路径读写、写工具没有 idempotency、高风险工具没有 confirmation_required、ToolDefinition 里塞 allowedAgents / allowedModes。

### 24.3 Runtime 反模式

runtime 直接访问 Product Tool Provider；runtime 持有产品 service credential；runtime 决定最终权限；runtime 绕过 Tool Proxy；runtime 私有配置反向定义 AgentPackage；Waggle core 依赖某个 runtime 私有类型；生产路径依赖默认 extension / skill / config discovery。

### 24.4 产品边界反模式

Waggle 直接写产品数据库；Waggle 替代 Product Backend；Waggle 直接拥有业务对象生命周期；用户确认由模型或 runtime 隐式完成；普通用户被迫理解 RunPermissionBoundary、Tool Proxy、Trace/Audit 等内部概念；产品把前端 API 直接暴露给 Agent。

### 24.5 治理反模式

只靠 prompt 约束安全；只靠 allowlist 而没有 run-level boundary；无法解释 tool allow / ask / deny；trace 缺失仍继续执行高影响动作；权限校验失败时默认允许；审计记录无法追溯 package version、actor、workspace、confirmation；把实现载体命名成核心概念，导致产品语义漂移。

## 25. 最终定义

> **Waggle 是 CrewBeeLab 面向 Agent-native 产品的通用受控 Agent Harness / Agent Control Plane。它用 AgentPackage 定义产品 Agent 能力，用 ProductIntegration 定义产品接入，用 AgentSession 承载上下文与可操作世界，用 AgentRun 推进一次执行，用 RunPermissionBoundary 表达本次执行的最小权限边界，并通过 Tool Proxy、Permission Guard、SandboxProfile、Trace 和 Audit 保证 Agent 只能在被授权、可验证、可解释、可审计的范围内行动。**

一句话收束：

> **Waggle 不是让 Agent 拥有系统，而是让系统安全地拥有 Agent。**
