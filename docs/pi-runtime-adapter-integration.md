# BeeLoop PI Runtime 集成、框架与实现文档 v0.2

> 产品名称：BeeLoop
> 文档主题：PI Runtime 集成方式、框架边界、生产实现路径与工程落地方案
> 文档版本：v0.2
> 更新时间：2026-05-15
> 当前仓库状态：`packages/runtime-pi` 已声明并导入真实 PI packages 作为 API 锚点，但仍是 contract skeleton：没有真实 PI SDK / PI core loop/session 执行，没有真实 Tool Proxy 网络调用，也没有 Model Gateway provider bridge 实现。
> 核心结论：**PI 是 BeeLoop 的 Runtime Adapter，不是 BeeLoop 的权限治理层；BeeLoop 成熟生产主路径应优先基于 `pi-agent-core`，调试 / 快速原型路径可使用 `pi-coding-agent` SDK。**

---

## 0. 最终设计结论

BeeLoop 的 PI 集成采用双层 Runtime Adapter：

```text
Production Path:
  BeeLoop Run Runtime
    → PiCoreAdapter
      → @earendil-works/pi-agent-core

Dev / Prototype Path:
  BeeLoop Runner / Playground
    → PiCodingSdkAdapter
      → @earendil-works/pi-coding-agent createAgentSession()
```

```text
PI 负责：Agent loop、model/tool calling mechanics、streaming event surface、AgentMessage / AgentTool / Agent state mechanics。
BeeLoop 负责：Run lifecycle、Package Registry、Tool Registry、Permission Guard、Capability Token、Tool Proxy、Sandbox Runtime、Model Gateway、Memory Service、Context Packager、Trace / Audit、Eval / Proposal / Release、Product boundary and user confirmation bridge。
```

一句话：**PI is execution substrate. BeeLoop is control plane.**

生产系统中，BeeLoop 不把核心循环治理、工具治理、上下文注入、记忆持久化、run trace、权限判断和 retry / resume 交给 PI 的高层 coding-agent session 系统全权处理。`createAgentSession()` 可用于调试、playground 和快速验证，但成熟生产主路径下沉到 `pi-agent-core`。

---

## 1. PI 调研结论

PI 是 minimal terminal coding harness，核心保持小，通过 TypeScript extensions、skills、prompt templates、themes 和 pi packages 扩展。BeeLoop 当前只把 PI 作为 runtime substrate。

| PI package | BeeLoop 用法 |
| --- | --- |
| `@earendil-works/pi-agent-core` | 生产主路径候选：Agent runtime、tool calling、state management、event streaming。 |
| `@earendil-works/pi-coding-agent` | 高层 coding agent SDK / CLI-like 层：快速嵌入、调试、playground，不作为唯一生产路径。 |
| `@earendil-works/pi-ai` | 多 provider LLM API，可作为 BeeLoop Model Gateway 的底层 provider adapter 之一。 |
| `@earendil-works/pi-tui` | TUI 组件，BeeLoop 生产不依赖。 |
| `@earendil-works/pi-web-ui` | Web chat 组件，BeeLoop 生产不依赖。 |

对 BeeLoop 有价值的是 Agent loop、AgentMessage / AgentTool / AgentEvent 类型系统、event streaming、beforeToolCall / afterToolCall hook、parallel / sequential tool execution、Agent state、custom stream function / model provider 接入点、continue / abort / waitForIdle 控制能力，以及 high-level `createAgentSession()` 的快速原型能力。

PI 不承担权限治理、业务 Tool Registry、Capability Token、PlanBee Tool Proxy、业务 ActionPlan 用户确认、长期记忆持久化、Package Registry / Release、Tool / Skill Proposal、Agent Package 签名校验、Sandbox Runtime、业务审计和 Developer Console 管理面。

已核验 PI core 低层 API 名称：`agentLoop()` / `agentLoopContinue()`；不存在 `runAgentLoopContinue()` export。真实实现前必须 pin PI packages 并核验安装后的 `.d.ts`，再决定使用 `Agent` 高层状态 API 还是 `agentLoopContinue()` 低层循环 API。

当前工程已在 `packages/runtime-pi/package.json` 固定声明：`@earendil-works/pi-agent-core@0.74.0`、`@earendil-works/pi-ai@0.74.0`、`@earendil-works/pi-coding-agent@0.74.0`。这些 imports 只允许出现在 `packages/runtime-pi`；`packages/sdk` 与 `packages/core` 必须保持 PI-free。

---

## 2. BeeLoop 当前实现基线与本次调整

当前已有：TypeScript-first monorepo、SDK 类型合同、Capability Token、Tool Registry 校验、Agent Package Manifest 校验、Permission Guard 决策、PlanBeeAgent example package、PlanBee tool registry、security policy、Helm sandbox hardening、NetworkPolicy、diagnostics / tests / typecheck / build / build verification 闭环。

当前尚未真实实现：Fastify HTTP server、PostgreSQL / Redis repository、真实 PI SDK session 调用、Kubernetes Job 创建器、Tool Proxy 网络调用、Model Gateway、Memory / Trace / Audit persistence、Developer Console UI。

本次 v0.2 调整把 PI 路径从单一 `runtime-pi → createAgentSession()` 升级为：

```text
runtime-pi → PiCoreAdapter        # 生产主路径
runtime-pi → PiCodingSdkAdapter   # 调试 / 原型路径
```

Coding SDK 层关键修正：如果注入 BeeLoop custom tools，不能使用 `noTools: "all"`，必须使用 `noTools: "builtin"`，以禁用 PI built-ins 但保留 BeeLoop custom tools。

---

## 3. PI 集成目标校验

| 目标 | 是否满足 | 设计方式 |
| --- | --- | --- |
| 嵌入 Node.js 应用 | 满足 | `PiCodingSdkAdapter` 可用 `createAgentSession()` 直接嵌入；`PiCoreAdapter` 也运行在 Node.js Runner 中。 |
| 完全自主控制核心循环 | 满足 | 生产主路径使用 `pi-agent-core`，BeeLoop 自己控制 messages、context、tools、events、trace、memory、retry、sandbox。 |

最终：PI Coding SDK = 快速集成 / 调试 / Playground；PI Agent Core = BeeLoop 成熟生产主路径。

---

## 4. 最新工程结构

BeeLoop v0.3 保持少量 package + core 内部模块化：

```text
apps/
  control-plane/
  runner/
  dev-console/
packages/
  sdk/
  core/
  runtime-pi/
examples/
  planbee-agent/
  sample-agent-package/
```

`packages/sdk` 只包含 BeeLoop 对外合同，不依赖 PI。`packages/core` 定义 runtime-agnostic 控制面合同，不依赖 PI。`packages/runtime-pi` 是唯一允许声明和导入 PI packages 的 workspace package。

当前 `packages/runtime-pi/src/` v0.2 对齐文件：

```text
index.ts
types.ts
pi-core-adapter.ts
pi-coding-sdk-adapter.ts
pi-runtime-adapter.ts
pi-tool-bridge.ts
pi-tool-factory.ts
pi-event-bridge.ts
pi-message-bridge.ts
pi-model-bridge.ts
pi-model-gateway.ts
pi-resource-loader.ts
pi-settings.ts
pi-session-factory.ts
pi-session-manager.ts
pi-errors.ts
pi-error-map.ts
pi-adapter.ts
```

当前 `apps/runner/src/` v0.2 对齐文件：

```text
main.ts
load-run-envelope.ts
run-pi-core.ts
run-pi-coding-sdk.ts
run-once.ts
emit-run-event.ts
shutdown.ts
runner-services.ts
runner-event-emitter.ts
runner-config.ts
run-payload-loader.ts
pi-session-runner.ts
index.ts
```

生产默认：`apps/runner → PiCoreAdapter`。调试可选：`PiCodingSdkAdapter` / `pi-coding-sdk`。

---

## 5. Runtime Adapter Contract

BeeLoop core 定义 runtime-agnostic 接口：

```ts
export interface RuntimeAdapter {
  readonly id: string;
  readonly kind: "pi-core" | "pi-coding-sdk" | "mock" | "custom";
  execute(input: RuntimeExecutionInput): Promise<RuntimeExecutionResult>;
  abort?(runId: string, reason: string): Promise<void>;
}
```

当前合同落在：

- `packages/sdk/src/runtime.ts`
- `packages/core/src/runtime/runtime-adapter.ts`
- `packages/core/src/runtime/runtime-tool-executor.ts`
- `packages/core/src/runtime/runtime-event-sink.ts`

重要不变量：`RuntimeToolExecutor` 在 BeeLoop core 中实现，runtime-pi 只调用它，不绕过它。

---

## 6. PiCoreAdapter：生产主路径

`PiCoreAdapter` 是 BeeLoop 成熟生产主路径，目标包是：

```text
@earendil-works/pi-agent-core
@earendil-works/pi-ai
```

生产职责划分：

```text
BeeLoop Control Plane: 接收 run、校验 package/policy/tool registry、签发 capability token、创建 sandbox、记录 run state。
BeeLoop Runner: 加载 RunEnvelope、调用 Context Packager、构造 AgentContext / AgentTool[]、消费 PI events、工具调用经 BeeLoop Tool Executor。
BeeLoop Core: Permission Guard、Tool Proxy、Trace Recorder、Memory Service、Audit Recorder。
Pi Agent Core: Agent loop、model streaming、tool call lifecycle、Agent event surface。
```

执行流程：Receive RuntimeExecutionInput → resolve system prompt → resolve model through Model Gateway bridge → context to `AgentMessage[]` → tools to `AgentTool[]` → configure hooks → consume Agent events → emit BeeLoop trace/events → wait terminal event → return result。

当前 skeleton 表达：

- `AgentContext` / `AgentMessage[]` / `AgentTool[]` / `AgentLoopConfig` / `AgentEvent`。
- 已核验低层 API anchor：`agentLoopContinue`。
- 兼容 v0.2 伪代码中的 stateful `Agent.prompt()` / `Agent.continue()` / `waitForIdle()` 设计意图；真实实现前以 pinned `.d.ts` 决定最终 API。
- `beforeToolCall` 只做 early reject / trace preflight；authoritative permission decision 必须仍在 `RuntimeToolExecutor.execute`。

Durable turns：BeeLoop 不依赖 PI session JSONL 作为持久化源，而是使用 BeeLoop 自己的 `run_trace_events` 和 `agent_messages`。`message_end`、`tool_execution_*`、`turn_end` 都进入 BeeLoop durable log，retry/resume 从 BeeLoop durable log 重建 context。

---

## 7. PiCodingSdkAdapter：调试与快速原型路径

`PiCodingSdkAdapter` 使用 `@earendil-works/pi-coding-agent`，适合本地开发、Developer Console Playground、集成验证、临时 demo、对比 PI 默认行为；不作为生产主路径。

工具配置：

```text
customTools.length > 0 → noTools: "builtin"
customTools.length === 0 and pure_chat_mode → noTools: "all"
```

必须禁用或替换默认 discovery：DefaultResourceLoader extensions/skills/prompts/AGENTS.md、SettingsManager file mode、SessionManager file mode、AuthStorage local files、ModelRegistry local files。当前 skeleton 要求 LockedResourceLoader、`SessionManager.inMemory()`、`SettingsManager.inMemory()`、BeeLoop Model Gateway registry/auth storage。

---

## 8. Tool Bridge

PI 不直接执行产品工具，所有工具必须通过 BeeLoop Tool Executor：

```text
Pi tool call → PiToolBridge → RuntimeToolExecutor → Capability Token Validator → Permission Guard → Tool Registry → Schema Validator → Rate Limiter → Tool Proxy → Product Internal Tool API
```

`toPiAgentTool` / `toPiCodingTool` skeleton 位于 `pi-tool-bridge.ts`，当前只返回合同计划，不创建真实 PI tool。`toPiCoreToolResult` 表达 `ok` / `ask` / `deny` / `error` 到 PI-safe result 的映射，且只返回 redacted details。

---

## 9. Event Bridge

PI Core event 到 BeeLoop event 映射：

| PI event | BeeLoop event |
| --- | --- |
| `agent_start` | `run.agent_started` |
| `agent_end` | `run.agent_completed` |
| `turn_start` | `run.turn_started` |
| `turn_end` | `run.turn_completed` |
| `message_start` | `message.started` |
| `message_update` | `message.delta` |
| `message_end` | `message.completed` |
| `tool_execution_start` | `tool.call.started` |
| `tool_execution_update` | `tool.call.delta` |
| `tool_execution_end` | `tool.call.completed` / `tool.call.failed` |

BeeLoop 必须保证 run-scoped sequence 单调、`message.completed` 在下一次 tool preflight 前持久化、permission decisions 是 trace events、callback retry 不重复插入 trace rows、product callback events 幂等。

---

## 10. Message Bridge 与 Context Packager

BeeLoop Context Packager 输入：system safety policy、compiled permission policy、Agent Package prompt、current user message、session summary、product context、memory recall、tool result summaries。

系统 prompt 不作为普通 message 注入，而作为 PI `AgentContext.systemPrompt` / Agent initial state。UI-only card / trace-only message 可以保留在 BeeLoop durable log，但进入 LLM 前必须过滤或摘要。

Context 优先级：System Safety Policy > Permission Policy > Agent Package Prompt > Current User Instruction > Product Business Context > Session Summary > Relevant Long-term Memory > Tool Results。任何 memory 不能覆盖 permission policy。

---

## 11. Model Bridge / Model Gateway

模型密钥不进入 Agent 沙盒：PI Core Agent → streamFn / model adapter → BeeLoop Model Gateway → provider API。

v0.2-v0.3 建议使用 `@earendil-works/pi-ai` + BeeLoop-controlled AuthStorage / ModelRegistry；v0.4+ 增加 BeeLoop native streamFn 作为 Model Gateway 主路径。

---

## 12. Resource Loading 与 Package Loading

生产不使用 PI DefaultResourceLoader 作为入口。不加载用户级/project extensions、workspace `.pi/settings.json`、workspace `AGENTS.md`、workspace `.pi/prompts`、workspace `.pi/skills`、agentDir `auth.json`、agentDir `models.json`。

BeeLoop Package Registry 生成只读 package bundle，并携带 manifestHash、promptHash、toolSchemaHash、policyHash、memoryScopeHash、cardSchemaHash、signature。Coding SDK 路径必须使用 LockedResourceLoader，内容只能来自 BeeLoop Package Bundle。

---

## 13. Sandbox 集成

生产中 PI 在 per-run sandbox Pod 内的 `apps/runner` 运行。允许 `/scratch`、`/run/beeloop/input/run-envelope.json`、`/run/beeloop/package-readonly`、`/run/beeloop/output/events.jsonl`；禁止 host/source repo、`~/.pi`、`~/.ssh`、`.env`、Docker socket、Kubernetes service account token。

网络允许 control-plane、model-gateway、planbee internal tool endpoint；禁止 PostgreSQL、Redis、MinIO admin、Kubernetes API、arbitrary internet、host network、cloud metadata endpoint。Runner 必须有 run/tool/model/idle timeout 和 sandbox `activeDeadlineSeconds`。

---

## 14. Tool Execution Mode

默认：PlanBeeAgent sequential；read-only batch tools 可 parallel；write/proposal/high-risk tools sequential。Permission Guard 可强制 `riskLevel >= medium` 或 `confirmationRequired` 的工具使用 sequential。

---

## 15. Error Handling

Runtime error categories：package_load_failed、context_pack_failed、model_gateway_failed、model_stream_timeout、tool_permission_denied、tool_schema_invalid、tool_proxy_failed、tool_timeout、agent_loop_failed、sandbox_timeout、sandbox_evicted、callback_failed、trace_persist_failed。

Fail closed：无法校验权限 → deny；无法读取 package policy → fail run；无法写 trace → fail run；无法验证 capability token → deny；无法安全访问 product tool → fail tool call。

---

## 16. Run Resume / Retry

生产主路径使用 BeeLoop durable log，而不是 PI session file。读取 `run_trace_events` / `agent_messages` → 重建 PackedRunContext → 重建 AgentContext messages → 检查最后消息 → user/toolResult 则 continue，assistant terminal 则 already completed。

Tool retry 只允许 idempotent tools，并使用同一个 idempotencyKey。Model retry 由 BeeLoop Model Gateway 控制。

---

## 17. 与 PlanBee 的完整对接

```text
PlanBee Web → PlanBee Backend → POST /beeloop/v1/runs → BeeLoop Control Plane → sandbox Runner → PiCoreAdapter → RuntimeToolExecutor → PlanBee Internal Agent Tool API → callback/SSE → PlanBee Web
```

ActionPlan boundary：Agent 只能 `action_plans.create`，用户在 PlanBee Web 确认，PlanBee Backend 执行 deterministic write。BeeLoop 只运行 Agent 和记录 trace。

---

## 18. Testing Strategy

Unit tests：PiCoreAdapter tool/event/message/model bridge、ToolExecutor-only execution、PiCodingSdkAdapter `noTools: builtin` with custom tools、拒绝 `noTools: all + customTools`、LockedResourceLoader、raw API key 不进 sandbox。

Integration/sandbox/regression tests：PlanBee mock run、Permission Guard、protected tool deny、expired capability token deny、timeouts、trace sequence、callback idempotency、sandbox egress/FS restrictions、PI package version changes 不破坏 no-builtins invariant、PI event names exhaustive mapping。

---

## 19. Implementation Plan

1. Runtime Adapter contracts：`packages/core/src/runtime/runtime-adapter.ts`、RuntimeExecutionInput/Result、RuntimeToolExecutor、RuntimeEventSink。
2. Restructure runtime-pi：`pi-core-adapter.ts`、`pi-coding-sdk-adapter.ts`、`pi-tool-bridge.ts`、`pi-event-bridge.ts`、`pi-message-bridge.ts`、`pi-model-bridge.ts`。
3. Implement PiCodingSdkAdapter first for fast BeeLoop → PI → Tool Executor → PlanBee mock loop.
4. Implement PiCoreAdapter production path with pinned `pi-agent-core` `.d.ts`.
5. Runner App：Read RunEnvelope、instantiate PiCoreAdapter、execute、emit events、handle abort/timeout。
6. Control Plane integration：create run、persist run record、create sandbox Job、pass RunEnvelope、stream events、update status。
7. Security hardening：fail if built-ins/discovery/file managers/tool bypass are enabled.

---

## 20. Config Invariants

BeeLoop PI integration enforces:

```text
PI_BUILTIN_TOOLS_ENABLED=false
PI_EXTENSION_DISCOVERY_ENABLED=false
PI_PROJECT_SETTINGS_ENABLED=false
PI_SESSION_FILE_PERSISTENCE_ENABLED=false
PI_AUTH_FILE_ENABLED=false
PI_CUSTOM_TOOLS_SOURCE=beeloop-tool-registry
PI_MODEL_SOURCE=beeloop-model-gateway
PI_CWD=/scratch or /run/beeloop/workdir
PI_AGENT_DIR=/run/beeloop/agent-readonly
```

These invariants are encoded in `config/security.policy.v0.3.json`, `charts/beeloop/values.yaml`, `scripts/diagnostics.mjs`, and `test/piRuntimeAdapter.test.mjs`.

---

## 21. Updated `packages/runtime-pi` API

```ts
export { PiCoreAdapter } from "./pi-core-adapter.js";
export { PiCodingSdkAdapter } from "./pi-coding-sdk-adapter.js";
export { toPiAgentTool, toPiCodingTool } from "./pi-tool-bridge.js";
export { mapPiEventToBeeLoop } from "./pi-event-bridge.js";
export { toPiMessages, fromPiMessages } from "./pi-message-bridge.js";
export { createPiModelBridgePlan } from "./pi-model-bridge.js";
export { defaultPiRuntimeAdapter, devPiRuntimeAdapter } from "./pi-runtime-adapter.js";
```

当前 `defaultPiRuntimeAdapter` / `devPiRuntimeAdapter` 是无副作用 plan constants，不是真实已连接的 PI runtime singleton；生产默认仍由 runner 创建 `PiCoreAdapter` execution plan。

---

## 22. Changes to existing BeeLoop baseline

Before：`packages/runtime-pi` 只有责任常量和安全配置，且容易把 `noTools: "all"` 当成不可变项。

After：production `PiCoreAdapter` contract、debug `PiCodingSdkAdapter` contract、core path no built-in tools concept、coding SDK path custom tools use `noTools: "builtin"`、pure chat may use `noTools: "all"` only without custom tools。

---

## 23. Acceptance Criteria

Architecture：BeeLoop core 不 import PI packages；只有 `packages/runtime-pi` 可在真实实现中 import PI packages；runner 可运行 PiCoreAdapter 和 dev PiCodingSdkAdapter；Control Plane 不直接运行 PI；PlanBee Backend 不直接访问 PI。

Runtime：PlanBeeAgent todo_manager / decision_council 可通过 PiCoreAdapter 完成；所有 tool calls 经 RuntimeToolExecutor；所有 permission decisions 被 trace；`message_end` 持久化；run 可从 BeeLoop durable messages retry。

Security：PI built-in read/bash/edit/write never enabled in production；extension discovery/project settings/auth files ignored；runner 不能访问 business DB/arbitrary network；Agent 不能调用未注册工具、修改 package、扩大权限。

PlanBee：PlanBeeAgent 可 search todos / build candidates / check dedupe / create ActionPlan，但不能直接 create/update/delete Todo；Decision Council 不能访问 Todo tools；Docs draft 保存需要 PlanBee 用户动作。

---

## 24. Final Design Summary

`PiCoreAdapter` 是 production runtime path，BeeLoop controls messages/context/tools/events/memory/trace/retry/sandbox。`PiCodingSdkAdapter` 是 dev/prototype/playground path，使用 `createAgentSession()`、`noTools: "builtin"`、customTools、in-memory managers、locked loader。

最终关系：PlanBee Backend owns business data；BeeLoop owns Agent governance；PlanBeeAgent owns product-specific Agent behavior definition；PI owns only runtime mechanics。

最重要不变量：Agent 可以使用 PI 思考和调用工具，但 Agent 不能使用 PI 逃出 BeeLoop 边界。

> **BeeLoop should not be a wrapper around PI. BeeLoop should be a governed Agent Harness with PI as its first runtime adapter.**
