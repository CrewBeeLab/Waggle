# BeeLoop 当前实现基线 v0.3

> 本文只描述当前仓库中真实存在的代码、合同、配置、测试和构建脚本。v0.3 目前是 **contract skeleton**：没有落地的 HTTP Server、数据库访问、PI SDK 调用、Kubernetes 控制器、Tool Proxy 网络调用、Model Gateway、Memory/Trace/Audit 持久化和 Developer Console UI。

## 1. 当前实现状态

BeeLoop 当前是一个 **少量 workspace package + core 内部模块化** 的 TypeScript 工程。

已存在并可验证的能力：

- 根 npm workspace：`apps/*`、`packages/*`，并新增 `pnpm-workspace.yaml` 保持同一边界。
- 应用边界：`apps/control-plane`、`apps/runner`、`apps/dev-console`。
- package 边界：`packages/sdk`、`packages/core`、`packages/runtime-pi`。
- SDK 类型合同：Agent Package、Tool、Run、Runtime、Permission、Capability Token、Memory、Trace、Proposal。
- SDK v0.3 分层骨架：`schemas/`、`json-schema/`、`client/`、`types/`，并开始声明 Zod runtime schema seam（当前覆盖 RunRequest、CapabilityToken、ReleaseRequest）。
- Core 纯函数合同：Capability Token 签发/过期判断、Tool Registry 校验、Agent Package Manifest 校验、Permission Guard 决策。
- Core 内部模块骨架：runtime、registry、tools、permissions、capability、sandbox、context、storage、memory、models、events、trace、audit、evals、proposals、release。
- Runtime PI v0.3 / PI 集成 v0.2 双层骨架：production `PiCoreAdapter`、debug `PiCodingSdkAdapter`、adapter selector、message/tool/event/model bridges、session factory、tool factory、resource loader、settings、model gateway、session manager、error taxonomy。
- PlanBeeAgent 作为 example package：`examples/planbee-agent`，不是 BeeLoop workspace package。
- v0.3 合同配置：`config/security.policy.v0.3.json`、`config/tools.planbee.v0.3.json`、`config/package-registry.local.json`。
- Helm sandbox hardening 模板和受限 egress NetworkPolicy 模板。
- diagnostics / tests / typecheck / build / build verification 脚本闭环。

尚未真实实现的能力：

- `apps/control-plane` 只有 config/server/plugins/routes 的合同骨架，没有真实 Fastify server 实例和 handler；当前 route metadata 已覆盖 health、runs、packages、tools、memory、trace、proposals、releases、dev seams。
- `apps/runner` 只有 payload/session/event/config/core-vs-coding-sdk 的合同骨架，没有真实 PI SDK/core 执行。
- `packages/core` 没有数据库 repository、Tool Proxy HTTP 调用、Kubernetes Job 创建器、trace/audit/memory 持久化。
- `packages/runtime-pi` 已声明并导入真实 PI packages 作为 API 锚点，但没有真实 PI SDK/core loop/session 执行。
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

PI import 约束是：`sdk` / `core` 不 import `@earendil-works/*`；只有 `packages/runtime-pi` 可以声明和导入 PI packages。

## 3. 关键目录

```text
apps/
  control-plane/src/
    config.ts
    main.ts
    server.ts
    plugins/*
    routes/*
    routes.ts
    index.ts
  runner/src/
    main.ts
    runner-config.ts
    run-payload-loader.ts
    load-run-envelope.ts
    pi-session-runner.ts
    run-pi-core.ts
    run-pi-coding-sdk.ts
    run-once.ts
    emit-run-event.ts
    shutdown.ts
    runner-event-emitter.ts
    runner-services.ts
    index.ts
  dev-console/src/index.ts

packages/
  sdk/src/
    schemas/*
    release.ts
    json-schema/index.ts
    client/*
    runtime.ts
    types/index.ts
    *.ts
  core/src/
    context/*
    runtime/*
    storage/index.ts
    <existing core modules>
  runtime-pi/src/
    pi-adapter.ts
    pi-core-adapter.ts
    pi-coding-sdk-adapter.ts
    pi-runtime-adapter.ts
    pi-session-factory.ts
    pi-message-bridge.ts
    pi-tool-factory.ts
    pi-tool-bridge.ts
    pi-event-bridge.ts
    pi-resource-loader.ts
    pi-settings.ts
    pi-model-bridge.ts
    pi-model-gateway.ts
    pi-errors.ts
    pi-error-map.ts
    pi-session-manager.ts
    types.ts
    index.ts

config/
  security.policy.v0.3.json
  tools.planbee.v0.3.json
  package-registry.local.json
```

## 4. v0.3 新增合同面

| 区域 | 文件 | 当前真实职责 |
| --- | --- | --- |
| Control Plane | `config.ts`, `server.ts`, `main.ts` | 声明 Fastify/Zod/JSON Schema/config/entrypoint 合同；不启动 HTTP。 |
| Control Plane plugins | `plugins/*` | 声明 auth、db、redis、openapi、otel、error、security policy、schema registry、runtime adapter plugin seam；均为 contract skeleton，不装配真实服务。 |
| Control Plane routes | `routes/*` | 拆分 health/runs/packages/tools/memory/trace/proposals/releases/dev API route metadata。 |
| Runner | `runner-config.ts`, `run-payload-loader.ts`, `pi-session-runner.ts`, `run-pi-core.ts`, `run-pi-coding-sdk.ts`, `emit-run-event.ts`, `shutdown.ts`, `runner-event-emitter.ts`, `load-run-envelope.ts`, `runner-services.ts`, `run-once.ts`, `main.ts` | 声明 sandbox runner payload、PI core production path、PI coding SDK debug path、event stream、shutdown/timeouts、run envelope、runner services 和 run-once entrypoint seam。 |
| Runtime PI | `pi-core-adapter.ts`, `pi-coding-sdk-adapter.ts`, `pi-runtime-adapter.ts`, `pi-message-bridge.ts`, `pi-tool-bridge.ts`, `pi-event-bridge.ts`, `pi-model-bridge.ts`, `pi-errors.ts`, `pi-*.ts` | 声明 production `pi-core` 默认路径、debug/prototype `pi-coding-sdk` 辅助路径、coding SDK noTools 修正、Tool Proxy bridge、event bridge、message bridge、locked resource loader、settings/model bridge、error taxonomy、session lifecycle。 |
| SDK | `runtime.ts`, `schemas/`, `json-schema/`, `client/`, `types/`, `release.ts` | 声明 SDK runtime adapter contracts、schema descriptors、Zod runtime schema seam、JSON Schema registry、transport-based client seam、release contract 和 type barrel。 |
| Core | `runtime/`, `context/`, `storage/` | 声明 runtime orchestrator / adapter registry / tool executor / event sink、context packager plan 和 BeeLoop-owned storage boundaries。 |
| Config | `config/*.v0.3.json`, `package-registry.local.json` | v0.3 default-deny policy、PlanBee tool registry seed、本地 package registry seed。 |

## 5. 当前仍可执行的核心逻辑

- `validateToolRegistry(toolDefinitions)`：校验 tool registry 基本合同、防止 protected tool family 注册。
- `validateAgentPackageManifest(manifest, toolDefinitions)`：校验 package manifest 与 tool registry、policy、mode 一致性。
- `issueCapabilityToken(request)` / `isCapabilityTokenExpired(token)`：签发和检查 run-scoped capability token。
- `evaluateToolCall(input)`：对 tool call 返回 allow / ask / deny。
- `createBeeLoopClient(transport)`：只提供 transport-based client seam，不内置 HTTP fetch。
- `runRequestZodSchema` / `capabilityTokenZodSchema` / `releaseRequestZodSchema`：表达外部输入 runtime validation seam；当前仍是 contract skeleton 范围内的 schema 起点，不代表 OpenAPI 生成链已完成。
- `createContextPackPlan(input)`、`createPiSessionPlan(input)`、runner/PI plan helpers：只返回计划/合同对象，不执行外部副作用。
- `PiCoreAdapter.createExecutionPlan(input)` 已表达 BeeLoop-owned AgentContext / AgentTool[] / AgentEvent / message bridge / durable retry 合同；仍不调用 PI core。
- `packages/runtime-pi` 已声明并导入真实 `@earendil-works/pi-agent-core`、`@earendil-works/pi-coding-agent`、`@earendil-works/pi-ai` 作为 API 锚点；`toPiMessages` / `fromPiMessages`、`toPiAgentTool` / `toPiCodingTool`、`mapPiEventToBeeLoop` 仍只返回或映射 contract skeleton 结构，不执行真实 PI loop/session。
- `createPiSessionPlan(input)` 保留给 `PiCodingSdkAdapter` debug/prototype 路径，表达 tool-enabled run 使用 `noTools: "builtin"`、no-tool run 使用 `noTools: "all"`；仍不调用 PI coding SDK。

## 6. Build manifest

Build manifest 产物路径已更新为：`dist/beeloop-v0.3.manifest.json`。

当前纳入 manifest hash 的源文件：

- `workspace.manifest.json`
- `config/security.policy.v0.3.json`
- `config/tools.planbee.v0.3.json`
- `config/package-registry.local.json`
- `examples/planbee-agent/agent.package.json`

## 7. Tests 当前覆盖

| 测试文件 | 覆盖点 |
| --- | --- |
| `test/framework.test.mjs` | workspace 技术栈、apps/packages 收敛、v0.3 Control Plane/Runner/SDK/Core/PI 骨架、Helm hardening、PlanBee run example。 |
| `test/piRuntimeAdapter.test.mjs` | 双层 PI adapter、production `pi-core` 默认、coding SDK noTools 修正、locked resource loader、RuntimeToolExecutor bridge、runner run envelope seams。 |
| `test/permissionGuard.test.mjs` | v0.3 PlanBee tool registry/package manifest 有效性、whitelisted tool allow、protected tools deny、Decision Council no-write、expired token deny、高风险确认 ask/deny。 |
| `test/buildManifest.test.mjs` | v0.3 build manifest 可验证当前源 inventory；tampered hash 会被拒绝。 |

## 8. v0.3 目标合同与当前落点

当前实现已对齐的 v0.3 合同点：

- 少量 workspace package：`packages/sdk`、`packages/core`、`packages/runtime-pi`。
- Core 内部模块化：runtime、registry、tools、permissions、capability、sandbox、memory、context、models、events、trace、audit、evals、proposals、release、storage。
- Control Plane API route metadata 覆盖 Run / Package / Tool / Memory / Trace / Proposal / Release / Dev / Health。
- SDK 类型合同补齐 ReleaseRequest / ReleaseRecord、CapabilityToken 的 `packageVersion` / `nonce`、ToolDefinition 的 implementation/idempotency/rateLimit/audit 扩展字段、RunStatus 的完整 v0.3 状态。
- Tool Proxy、Model Gateway、Context Packager、EventEnvelope、EvalRun、Repository interfaces 已作为 core contract seam 声明。
- SandboxSpecBuilder 与 NetworkPolicyBuilder 已作为 core contract seam 声明，并与 Helm hardening 默认值保持同向。

仍未实现的成熟 Harness 能力：真实 server handler、repository implementation、Tool Proxy 网络调用、PI loop、K8s Job builder、Model Gateway、Memory persistence、Trace/Audit persistence、Developer Console UI。

## 9. 验证命令

```bash
npm run diagnostics
npm test
npm run typecheck
npm run build
npm run check
```

当前脚本仍依赖本地可用的 `tsc`。如果环境没有安装依赖或缺少 TypeScript 编译器，完整 diagnostics/test/build 会在 `tsc -b` 前置步骤失败。
