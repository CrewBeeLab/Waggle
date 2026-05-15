# BeeLoop 当前实现基线

> 本文只描述当前仓库中已经真实存在的代码、合同、配置、测试和构建脚本，用于后续迭代决策。没有落地的 HTTP Server、数据库访问、PI SDK 调用、Kubernetes 控制器、Tool Proxy 网络调用、Model Gateway、Memory/Trace/Audit 持久化和 Developer Console UI，不在本文中当作已实现能力。

## 1. 当前实现状态

BeeLoop 当前是一个 **少量 workspace package + core 内部模块化** 的 TypeScript 工程。

已经存在并可验证的能力：

- 根 npm workspace：`apps/*`、`packages/*`。
- 应用边界：`apps/control-plane`、`apps/runner`、`apps/dev-console`。
- package 边界：`packages/sdk`、`packages/core`、`packages/runtime-pi`。
- SDK 类型合同：Agent Package、Tool、Run、Permission、Capability Token、Memory、Trace、Proposal。
- Core 纯函数合同：Capability Token 签发/过期判断、Tool Registry 校验、Agent Package Manifest 校验、Permission Guard 决策。
- Core 内部模块骨架：runtime、registry、tools、permissions、capability、sandbox、memory、models、events、trace、audit、evals、proposals、release。
- PlanBeeAgent 作为 example package：`examples/planbee-agent`，不再作为 BeeLoop workspace package。
- Helm sandbox hardening 模板和受限 egress NetworkPolicy 模板。
- diagnostics / tests / typecheck / build / build verification 闭环。

尚未真实实现的能力：

- `apps/control-plane` 没有 Fastify server 实例和 route handler。
- `apps/runner` 没有真实 PI SDK session 执行。
- `packages/core` 没有数据库 repository、Tool Proxy HTTP 调用、Kubernetes Job 创建器、trace/audit/memory 持久化。
- `packages/runtime-pi` 只有 adapter 安全配置合同，没有真实 PI SDK 调用。
- `apps/dev-console` 只有信息区域清单，不是 UI 应用。

## 2. 工程决策

当前结构执行的决策是：

```text
BeeLoop 是整体 Harness；当前不把每个概念都拆成 npm package。
对外共享合同保留 sdk。
核心能力合并到 core 内部 module。
可替换且依赖特殊的 PI Adapter 保留 runtime-pi。
独立部署进程放 apps。
PlanBeeAgent 作为示例 package，不作为 BeeLoop 核心 package。
```

当前依赖方向应保持为：

```text
sdk ← core ← runtime-pi ← apps
```

禁止方向：

```text
sdk → core
core → apps
core → runtime-pi
runtime-pi → apps
```

## 3. 框架与配置

### 3.1 根工程

- 根包名：`@crewbeelab/beeloop`。
- 版本：`0.1.0`。
- Module system：`type: module`。
- Workspaces：`apps/*`、`packages/*`。
- Node 基线：`>=24.0.0`。
- devDependencies：`typescript ^5.9.0`、`@types/node ^24.0.0`。

### 3.2 技术栈声明

真实声明位置：`workspace.manifest.json`。

| 维度 | 当前声明 |
| --- | --- |
| language | TypeScript |
| nodeRuntime | Node.js 24 LTS |
| apiFramework | Fastify |
| schemaStack | Zod + JSON Schema |
| runtimeAdapters | PI |
| deployment | K3s / Kubernetes Job / Helm |
| observability | OpenTelemetry Collector |

注意：Fastify 和 Zod 当前是依赖/边界声明，还没有真实 handler 或 runtime schema 接入。

### 3.3 TypeScript 配置

- `tsconfig.base.json`：统一 strict 配置，`target` 为 `ES2024`，`module` / `moduleResolution` 为 `NodeNext`。
- path alias：
  - `@crewbeelab/beeloop-sdk` → `packages/sdk/src/index.ts`
  - `@crewbeelab/beeloop-core` → `packages/core/src/index.ts`
  - `@crewbeelab/beeloop-runtime-pi` → `packages/runtime-pi/src/index.ts`
- `tsconfig.json`：根 composite project，无根 `src` 编译源，只引用 apps 与 packages。

### 3.4 npm scripts

| script | 当前真实行为 |
| --- | --- |
| `build:ts` | `tsc -b` 编译所有 project references。 |
| `diagnostics` | 先 `build:ts`，再运行仓库形态、安全不变量和合同检查。 |
| `test` | 先 `build:ts`，再运行 Node.js 内置 test runner。 |
| `typecheck` | 逐个 `tsc -p <project>/tsconfig.json --noEmit`。 |
| `build:contracts` | 生成 `dist/beeloop-v0.1.manifest.json`。 |
| `verify:build` | 校验 build manifest 与当前源合同/hash 一致。 |
| `build` | `build:ts` + `build:contracts` + `verify:build`。 |
| `check` | diagnostics + tests + typecheck + build。 |

## 4. 完整目录结构

以下结构忽略 `.git/`；`dist/` 与各 package 下的 `dist/` 是编译/manifest 产物，已被 `.gitignore` 忽略。

```text
BeeLoop/
├─ .gitignore
├─ README.md
├─ package.json
├─ tsconfig.base.json
├─ tsconfig.json
├─ workspace.manifest.json
│
├─ apps/
│  ├─ control-plane/
│  │  ├─ README.md
│  │  ├─ package.json
│  │  ├─ tsconfig.json
│  │  └─ src/
│  │     ├─ index.ts
│  │     └─ routes.ts
│  ├─ runner/
│  │  ├─ README.md
│  │  ├─ package.json
│  │  ├─ tsconfig.json
│  │  └─ src/index.ts
│  └─ dev-console/
│     ├─ README.md
│     ├─ package.json
│     ├─ tsconfig.json
│     └─ src/index.ts
│
├─ packages/
│  ├─ sdk/
│  │  ├─ package.json
│  │  ├─ tsconfig.json
│  │  └─ src/
│  │     ├─ agent-package.ts
│  │     ├─ capability-token.ts
│  │     ├─ index.ts
│  │     ├─ json.ts
│  │     ├─ memory.ts
│  │     ├─ permission.ts
│  │     ├─ proposal.ts
│  │     ├─ run.ts
│  │     ├─ tool.ts
│  │     └─ trace.ts
│  ├─ core/
│  │  ├─ package.json
│  │  ├─ tsconfig.json
│  │  └─ src/
│  │     ├─ index.ts
│  │     ├─ audit/index.ts
│  │     ├─ capability/capability-token.ts
│  │     ├─ capability/index.ts
│  │     ├─ contracts/index.ts
│  │     ├─ evals/index.ts
│  │     ├─ events/index.ts
│  │     ├─ json/json-contract.ts
│  │     ├─ memory/index.ts
│  │     ├─ models/index.ts
│  │     ├─ permissions/index.ts
│  │     ├─ permissions/permission-guard.ts
│  │     ├─ proposals/index.ts
│  │     ├─ registry/index.ts
│  │     ├─ registry/package-registry.ts
│  │     ├─ registry/tool-registry.ts
│  │     ├─ release/index.ts
│  │     ├─ runtime/index.ts
│  │     ├─ sandbox/index.ts
│  │     ├─ tools/index.ts
│  │     └─ trace/index.ts
│  └─ runtime-pi/
│     ├─ package.json
│     ├─ tsconfig.json
│     └─ src/index.ts
│
├─ examples/
│  ├─ planbee-agent/
│  │  ├─ agent.package.json
│  │  └─ package.json
│  ├─ planbee-agent-loader/
│  │  ├─ README.md
│  │  └─ run-request.example.json
│  └─ sample-agent-package/
│     └─ agent.package.json
│
├─ charts/
│  └─ beeloop/
│     ├─ Chart.yaml
│     ├─ values.yaml
│     └─ templates/
│        ├─ networkpolicy-sandbox.yaml
│        └─ runner-job.yaml
│
├─ config/
│  ├─ security.policy.v0.1.json
│  └─ tools.planbee.v0.1.json
│
├─ docs/
├─ scripts/
└─ test/
```

## 5. 类名 / 类型名 / 导出符号

### 5.1 class 声明

当前代码中没有 `class` 声明。现有实现采用 TypeScript `interface` / `type` / `const` / `function` 组织合同和纯函数。

### 5.2 SDK 类型合同：`packages/sdk/src/*`

| 文件 | 导出符号 | 职责 |
| --- | --- | --- |
| `json.ts` | `JsonObject`, `JsonSchema` | JSON 对象和 JSON Schema 占位类型。 |
| `run.ts` | `RunStatus`, `RunRequest` | Agent run 状态与创建 run 的请求形状。 |
| `agent-package.ts` | `RuntimeAdapterId`, `AgentRuntimeContract`, `AgentModeDefinition`, `AgentPackagePolicy`, `AgentPackageManifest`, `AgentPackageVersion` | SaaA Agent Package、mode、policy、version 合同。 |
| `tool.ts` | `RiskLevel`, `ToolDefinition<Input, Output>` | 工具定义、风险等级、schema、scope、endpoint、audit、effect 合同。 |
| `permission.ts` | `PermissionDecision`, `PermissionDecisionInput`, `PermissionDecisionOutput` | Permission Guard 输入/输出合同。 |
| `capability-token.ts` | `CapabilityToken` | 单次 run 的最小能力边界 token。 |
| `memory.ts` | `MemoryRecord` | 受控记忆记录合同。 |
| `trace.ts` | `RunTraceEvent` | Run Trace event 合同。 |
| `proposal.ts` | `ChangeProposal` | proposal-based evolution 的变更提案合同。 |
| `index.ts` | 上述类型 re-export | SDK barrel。 |

### 5.3 Core 合同与模块：`packages/core/src/*`

| 路径 | 导出符号 | 当前真实职责 |
| --- | --- | --- |
| `contracts/index.ts` | `PermissionDecision`, `PermissionDecisionValue`, `RiskLevel`, `RiskLevelValue`, `ProtectedToolPatterns`, `RequiredTraceEvents`, `BeeLoopV01Modules`, `isKnownRiskLevel` | 核心枚举常量、保护工具模式、必须 trace event、v0.1 模块列表、risk level 判断。 |
| `json/json-contract.ts` | `JsonRecord`, `isJsonRecord`, `readStringArray` | 外部 JSON 合同读取前的最小 runtime guard。 |
| `registry/tool-registry.ts` | `matchToolPattern`, `isProtectedTool`, `indexTools`, `validateToolDefinition`, `validateToolRegistry` | 工具 pattern 匹配、保护工具判断、工具索引和 registry 校验。 |
| `registry/package-registry.ts` | `getMode`, `allowedToolsForMode`, `validateAgentPackageManifest` | Agent package mode 查询、mode 允许工具计算、manifest 与 tool registry 一致性校验。 |
| `registry/index.ts` | registry validator re-export、`packageRegistryResponsibilities`, `packageVersionStatuses` | Registry module barrel 与责任常量。 |
| `capability/capability-token.ts` | `CapabilityTokenIssuanceRequest`, `IssueCapabilityTokenInput`, `issueCapabilityToken`, `isCapabilityTokenExpired` | Capability Token 签发与过期判断。 |
| `permissions/permission-guard.ts` | `ToolCallPermissionRequest`, `PermissionGuardDecision`, `EvaluateToolCallInput`, `evaluateToolCall` | Tool call allow / ask / deny 决策。 |
| `permissions/index.ts` | permission guard re-export、`permissionDecisionFlow`, `permissionDefaults` | Permissions module barrel 与默认规则。 |
| `runtime/index.ts` | `runLifecycle`, `runRuntimeResponsibilities` | Run lifecycle 与 runtime 责任清单。 |
| `tools/index.ts` | `toolProxyPipeline`, `permanentlyDeniedTools` | Tool Proxy 管线和永久禁止工具清单。 |
| `sandbox/index.ts` | `sandboxSecurityDefaults`, `sandboxAllowedEgress` | 沙盒默认安全边界。 |
| `memory/index.ts` | `memoryLayers`, `allowedMemoryTools`, `deniedMemoryTools`, `contextPriority` | 记忆层次、工具和 context priority。 |
| `models/index.ts` | `modelGatewayResponsibilities`, `modelGatewayBoundary` | Model Gateway 责任与边界常量。 |
| `events/index.ts` | `runEvents`, `messageEvents`, `toolEvents`, `memoryEvents`, `packageEvents` | 事件类型分组。 |
| `trace/index.ts` | `traceCoverage`, `redactionLevels` | Trace 覆盖项与脱敏等级。 |
| `audit/index.ts` | `auditEventFamilies`, `auditBoundaries` | 审计事件族和 BeeLoop/Product 审计边界。 |
| `evals/index.ts` | `evalTypes`, `planbeeRequiredEvals` | Eval 类型和 PlanBee 必须 eval 清单。 |
| `proposals/index.ts` | `proposalTypes`, `agentProposalLimits` | Proposal 类型和 Agent 可建议/不可直接执行边界。 |
| `release/index.ts` | `releaseFlow`, `releaseRequiredEvidence` | Release 状态流与发布证据清单。 |
| `index.ts` | 所有 core modules re-export | Core package barrel。 |

### 5.4 Runtime PI：`packages/runtime-pi`

| 文件 | 导出符号 | 当前真实职责 |
| --- | --- | --- |
| `src/index.ts` | `PiAdapterSecurityConfig`, `piAdapterSecurityConfig`, `piAdapterResponsibilities` | 声明 PI Adapter 必须 `noTools: "all"`、禁用 built-ins、禁用 extension discovery，只走 Model Gateway / Tool Proxy。 |

### 5.5 Apps

| 文件 | 导出符号 | 当前真实职责 |
| --- | --- | --- |
| `apps/control-plane/src/routes.ts` | `HttpMethod`, `ControlPlaneRoute`, `runApiRoutes`, `packageApiRoutes`, `toolApiRoutes`, `memoryApiRoutes`, `proposalApiRoutes`, `controlPlaneRoutes` | Control Plane API 路由清单；当前没有 Fastify handler。 |
| `apps/control-plane/src/index.ts` | `ControlPlaneBootstrapPlan`, `controlPlaneBootstrapPlan`, `controlPlaneRoutes` | Control Plane 启动计划元数据。 |
| `apps/runner/src/index.ts` | `RunnerBootstrapPlan`, `runnerBootstrapPlan`, `runnerResponsibilities` | sandbox runner 的部署/执行边界合同。 |
| `apps/dev-console/src/index.ts` | `DeveloperConsoleArea`, `developerConsoleAreas` | Developer Console 区域清单，普通用户不可见。 |

## 6. 核心实现流程

### 6.1 Tool Registry 校验

入口：`packages/core/src/registry/tool-registry.ts` 的 `validateToolRegistry(toolDefinitions)`。

当前校验：输入必须是 array；tool 必须具备非空 `name`、`version`、`requiredScope`、`implementationEndpoint`；`riskLevel` 必须属于 `low | medium | high | critical | system`；`confirmationRequired` 必须为 boolean；`allowedAgents` / `allowedModes` 必须为非空 string array；protected tool family 不能注册；`directBusinessWrite: true` 必须 `confirmationRequired: true`；tool name 不能重复。

### 6.2 Agent Package Manifest 校验

入口：`packages/core/src/registry/package-registry.ts` 的 `validateAgentPackageManifest(manifest, toolDefinitions)`。

当前校验：manifest 必须是 `AgentPackage`；`toolManifest.allowedTools` 必须非空且全部存在于 Tool Registry；package policy 必须 default deny、no self modification，并包含所有 protected patterns；mode tool 必须被 package 和 tool definition 同时允许；`allowBusinessWrites: false` 的 mode 不能暴露 direct business write tool；`decision_council` 不能暴露 `todos.*` / `action_plans.*`；manifest 必须包含 required trace events。

### 6.3 Capability Token

入口：`packages/core/src/capability/capability-token.ts`。

`issueCapabilityToken` 根据 manifest mode allowed tools 签发冻结的 run-scoped token，默认 TTL 为 900 秒；`isCapabilityTokenExpired` 使用 `expiresAt <= now` 判断过期。

### 6.4 Permission Guard

入口：`packages/core/src/permissions/permission-guard.ts` 的 `evaluateToolCall(input)`。

当前决策顺序：非法 tool request、无效 token、过期 token、agent/mode/workspace mismatch、protected tool、token deniedTools、token allowedTools 缺失、tool definition 缺失/无效/name mismatch、tool 不允许 agent/mode、高风险无确认策略，均返回 deny；`confirmationRequired: true` 返回 ask；否则 allow。

## 7. 当前合同数据

### 7.1 Security Policy

文件：`config/security.policy.v0.1.json`。

关键值：default deny；Capability Token TTL 900 秒；16 个 protected tool patterns；sandbox 拒绝 host filesystem、database、redis、Docker socket、Kubernetes API、arbitrary network、package mutation、permission mutation；long-term memory write 为 proposal-only；Agent evolution 为 proposal-only；PlanBee business writes owned by PlanBee Backend。

### 7.2 PlanBee Tool Registry

文件：`config/tools.planbee.v0.1.json`。

当前注册 12 个 tool：`todos.search`、`todos.get`、`settings.get_taxonomy`、`todos.build_candidate`、`dedupe.check`、`action_plans.create`、`docs.draft_from_chat`、`docs.draft_decision_note`、`docs.propose_link_todos`、`memory.recall`、`memory.propose_write`、`event.emit_card`。所有 tool 当前均只允许 `planbee-agent`，且 `directBusinessWrite` 均为 `false`。

### 7.3 PlanBeeAgent Example

文件：`examples/planbee-agent/agent.package.json`。

当前 modes：

- `todo_manager`：可读/候选/查重/ActionPlan proposal/Doc link proposal/memory/event，不直接写业务数据。
- `decision_council`：只可 draft docs、memory proposal、emit card；不能 Todo/ActionPlan。
- `docs_assistant`：可 draft docs、propose doc-todo links、memory proposal、emit card。

## 8. Build manifest

Build manifest 产物：`dist/beeloop-v0.1.manifest.json`。

相关脚本：

- `scripts/build-contract-files.mjs`：workspace root、JSON 读取、hash、manifest 读写。
- `scripts/build-manifest-contract.mjs`：manifest 构造、hash 附加、源合同校验、manifest verification。
- `scripts/build.mjs`：加载源文件、调用 core validators、生成 manifest。
- `scripts/verify-build.mjs`：校验 manifest 与当前源文件/hash 一致。

当前纳入 manifest hash 的源文件：

- `workspace.manifest.json`
- `config/security.policy.v0.1.json`
- `config/tools.planbee.v0.1.json`
- `examples/planbee-agent/agent.package.json`

## 9. Tests 当前覆盖

| 测试文件 | 覆盖点 |
| --- | --- |
| `test/framework.test.mjs` | workspace 技术栈、apps/packages 收敛、Control Plane routes、PI Adapter 安全配置、runner sandbox boundary、Helm hardening、PlanBee run example。 |
| `test/permissionGuard.test.mjs` | PlanBee tool registry/package manifest 有效性、whitelisted tool allow、protected tools deny、Decision Council no-write、expired token deny、高风险确认 ask/deny。 |
| `test/buildManifest.test.mjs` | build manifest 可验证当前源 inventory；tampered hash 会被拒绝。 |

## 10. 迭代决策含义

当前稳定边界：

1. `sdk` 是对外合同包，后续可补 Zod / JSON Schema / client。
2. `core` 是 BeeLoop 内部核心能力包，后续实现 runtime、permission、tools、memory、trace、audit、release 等都应先放 core 内部 module。
3. `runtime-pi` 是可替换 runtime adapter 包，保留独立以隔离 PI SDK 依赖和替换成本。
4. `apps/runner` 是独立部署 artifact，后续作为 sandbox 镜像入口。
5. PlanBeeAgent 暂作为 example，不把产品 package 固化为 BeeLoop 内部 package。

不应误判为已完成的事项：

- Control Plane 还不能监听 HTTP。
- Runner 还不能执行 PI session。
- Core 还没有真实 persistence、Tool Proxy、Sandbox Manager、Model Gateway。
- Runtime PI 还没有真实 PI SDK integration。
- Dev Console 还不是 UI。

## 11. 验证命令

```bash
npm run diagnostics
npm test
npm run typecheck
npm run build
```

或一次性执行：

```bash
npm run check
```
