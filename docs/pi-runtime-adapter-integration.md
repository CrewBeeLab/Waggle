# BeeLoop PI Runtime Adapter 集成设计与落地基线 v0.1

> 本文把 PI 集成设计收敛为当前 BeeLoop v0.3 工程的可检查合同。当前仍是框架骨架：没有真实 PI SDK 调用，没有真实 Tool Proxy 网络调用，也没有 Model Gateway provider bridge 实现。

## 1. 核心结论

```text
PI is execution substrate.
BeeLoop is control plane.
```

BeeLoop owns：Run lifecycle、Package Registry、Tool Registry、Permission Guard、Capability Token、Sandbox Manager、Model Gateway、Memory、Context Packager、Trace/Audit、Eval/Proposal/Release。

PI provides：Agent session runtime、model/tool-calling loop、streaming events、custom tool execution hook、session/message mechanics。

依赖方向保持：

```text
sdk ← core ← runtime-pi ← apps/runner
```

`sdk` 和 `core` 不依赖 PI；`runtime-pi` 是唯一未来可以引入 `@earendil-works/pi-coding-agent` 的包。

## 2. noTools 修正

PI tool-enabled run 使用：

```text
noTools: "builtin"
tools: exact BeeLoop custom tool names
customTools: generated BeeLoop tools
```

完全无工具 run 使用：

```text
noTools: "all"
tools: []
customTools: []
```

当前落地位置：

- `packages/runtime-pi/src/pi-adapter.ts`
- `packages/runtime-pi/src/pi-session-factory.ts`
- `config/security.policy.v0.3.json`
- `test/piRuntimeAdapter.test.mjs`

## 3. 当前新增框架文件

### SDK runtime contract

`packages/sdk/src/runtime.ts` 定义：

- `RuntimeAdapter`
- `RuntimeRunInput`
- `RuntimeRunResult`
- `RuntimeEventSink`
- `RuntimeToolExecutor`
- `RuntimeModelSelection`
- `SandboxRuntimeContext`

### Core runtime seams

`packages/core/src/runtime/` 新增：

- `run-orchestrator.ts`
- `runtime-adapter-registry.ts`
- `runtime-tool-executor.ts`
- `runtime-event-sink.ts`

这些文件只表达 BeeLoop-owned orchestration、tool execution 和 event sink 边界，不调用 runtime adapter。

### runtime-pi seams

`packages/runtime-pi/src/` 新增：

- `pi-runtime-adapter.ts`
- `pi-session-factory.ts`
- `pi-tool-factory.ts`
- `pi-model-gateway.ts`
- `pi-settings.ts`
- `pi-error-map.ts`

既有 `pi-adapter.ts`、`pi-event-bridge.ts`、`pi-resource-loader.ts`、`pi-session-manager.ts`、`pi-tool-bridge.ts` 已更新为 PI 集成合同语义。

### runner seams

`apps/runner/src/` 新增：

- `load-run-envelope.ts`
- `runner-services.ts`
- `run-once.ts`

Runner 仍不直接访问 PlanBee API / DB；它只加载 Control Plane 准备好的 run envelope，并通过 runtime-pi 计划一次 sandboxed run。

## 4. PI production session 策略

生产期 PI session 必须满足：

- `cwd` 指向 sandbox cwd；
- `agentDir` 指向 sandbox 临时 agentDir；
- `SessionManager.inMemory`；
- `SettingsManager.inMemory`；
- `locked_beeloop_resource_loader`；
- `beeloop_model_gateway_registry` 和短期 auth storage；
- `RuntimeToolExecutor.execute` 是 custom tool 的唯一执行路径；
- session dispose 是后续真实实现必须保证的 lifecycle gate。

## 5. 禁止项

生产默认禁止：

- PI built-ins：`read`、`bash`、`edit`、`write`、`grep`、`find`、`ls`；
- default project/global ResourceLoader discovery；
- project/global extensions、skills、prompts、settings；
- PI packages；
- PI hot reload；
- Agent-triggered active tool mutation；
- raw model provider keys entering runner/package/prompt；
- runtime-pi 直接访问 PlanBee API、BeeLoop PostgreSQL、Redis 或 object store。

## 6. 当前验证覆盖

- `test/framework.test.mjs`：检查 v0.3 skeleton、PI noTools/in-memory manager 基线、runner/sandbox boundary。
- `test/piRuntimeAdapter.test.mjs`：检查 PI noTools 修正、locked resource loader、RuntimeToolExecutor bridge、runner run envelope seams。
- `scripts/diagnostics.mjs`：在完整 `tsc` 可用时强制检查 PI 集成不变量。

## 7. 后续里程碑

1. 引入真实 PI SDK 依赖并实现 `PiRuntimeAdapter.execute()`。
2. 实现 `defineTool()` 转换和 JSON Schema/TypeBox bridge。
3. 实现 PI event → BeeLoop `RunTraceEvent` 映射。
4. 实现 locked ResourceLoader / in-memory managers 的真实 PI binding。
5. 实现 runner `loadRunEnvelope()` / `runOnce()` 副作用路径。
6. 接入 Model Gateway provider bridge，并验证 raw provider keys 不进入 runner。

## 8. 外部调研锚点

当前 PI SDK 语义以官方仓库文档为依据：

- SDK package：`@earendil-works/pi-coding-agent`
- GitHub repo：`earendil-works/pi-mono`
- 关键文档：`packages/coding-agent/docs/sdk.md`、`rpc.md`、`json.md`
- 已核验语义：`createAgentSession()` options、`noTools: "all" | "builtin"`、`tools` allowlist、`customTools`、`SessionManager.inMemory()`、`SettingsManager.inMemory()`、`ResourceLoader` 默认发现、`session.subscribe()` event surface。

注意：PI 处于 pre-1.0 快速演进阶段；真实实现前必须 pin 版本，并用安装包 `.d.ts` 再核验 `CreateAgentSessionOptions`。
