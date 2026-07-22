# Run 进度与工具失败公共合同

本文面向 Desktop、Web 和其他 Waggle 调用方，定义长任务进度、SSE 续传、工具失败分类与重复失败保护的最小公共合同。实现以 Control Plane 的持久 RunEvent 为权威，客户端不从消息文案、Run `updatedAt` 或本地计时器推断服务端状态。

## 1. 能力探测

`GET /waggle/v1/client/bootstrap` 的 `capabilities.runProgress` 和 compatibility/doctor 的 `streaming.runProgress` 描述当前合同：

```json
{
  "version": "v1",
  "minimumIntervalMs": 15000,
  "fields": ["phase", "lastProgressAt"]
}
```

旧服务没有该字段时，客户端应保持现有 Event/SSE 行为，不应伪造进度。SDK 从 `@crewbeelab/waggle-sdk@0.8.21` 起公开本页类型。

## 2. `run.progress`

`run.progress` 是产品可见、持久、可回放的 RunEvent：

```ts
type RunProgressPhase =
  | "preparing"
  | "model"
  | "tool"
  | "waiting_for_confirmation"
  | "finalizing";

interface RunProgressPayload {
  phase: RunProgressPhase;
  lastProgressAt: string;
}
```

`lastProgressAt` 是 Control Plane 观察到安全进展的服务端时间。阶段变化可立即发出；同阶段连续进展最多每 15 秒投影一次。payload 不得包含 thinking、prompt、token、tool args、文件内容、路径、provider 内部事件、URL 或凭据。

公开进度与内部 watchdog 是两套用途不同的时钟。runtime 的每次内部 Event 都可刷新 watchdog；公开 Event 经过限频，因此不能用相邻 `run.progress` 的间隔判断 Run 已超时。Run 是否失败、过期或等待确认，只由持久 Run 状态和 terminal/confirmation Event 决定。

Session terminal summary 保存最后 `lastProgressPhase` 与 `lastProgressAt`，用于完成后的恢复摘要；活跃界面应优先消费 RunEvent。

## 3. SSE 与 REST 游标

`GET /runs/:runId/events`、`/events/stream` 和 `/events:stream` 都接受 `afterSequence`、`fromSequence`；SSE 也接受 `Last-Event-ID`。响应只返回 sequence 大于游标的 Event。

服务端按 `runId + sequence > cursor` 增量查询 trace，并为同一 Run 合并并发投影刷新。投影缓存最多保留 32 个 Run，空轮询不会从 sequence 0 重放历史；工作区操作在写入时生成 trace，历史补写仅用于首次兼容 reconciliation。terminal Event 写出后 SSE 立即结束；Run 已终态但 terminal Event 尚未可见时最多 drain 5 秒。

客户端规则：

1. 持久化最后已应用 sequence，重连时原样提交。
2. 按 sequence 去重和排序，不按到达时间重排。
3. 同步 execute HTTP 断开不等于 Run 失败，不得因此重复 execute。
4. terminal Event 是 watcher 释放条件；heartbeat 不是业务 Event。

## 4. Tool failure

`tool.call.failed`、`tool.call.denied` 以及对应 `ToolCallPublicView.failure` 使用统一结构：

```ts
interface ToolFailure {
  category:
    | "schema_input"
    | "patch_parse"
    | "path_guard"
    | "policy"
    | "workspace_view"
    | "provider"
    | "internal";
  code: string;
  reason: string;
  recoveryAction:
    | "revise_input"
    | "request_permission"
    | "inspect_workspace"
    | "retry"
    | "contact_operator"
    | "stop";
  retryable: boolean;
  inputFingerprint?: string;
}
```

`code` 与 `category` 用于程序分支，`reason` 是安全、稳定的用户说明；客户端不得解析原始异常文案。指纹只基于 tool name 与脱敏输入的 canonical hash，不包含原始参数或路径。

| Category | 典型含义 | 默认恢复 |
| --- | --- | --- |
| `schema_input` | 输入或输出 schema 不满足合同 | revise input |
| `patch_parse` | patch 格式无法解析 | revise input |
| `path_guard` | 路径、symlink 或 workspace 边界拒绝 | revise input |
| `policy` | permission、scope、integration 或 idempotency 拒绝 | request permission |
| `workspace_view` | workspace/view 不存在或不可用 | inspect workspace |
| `provider` | provider timeout、限流、不可用或响应失败 | 仅 `retryable=true` 时 retry |
| `internal` | 无法安全归入以上类别或 loop guard | stop/contact operator |

## 5. 重复失败保护

Control Plane 按 `toolName + inputFingerprint + failure.code` 统计同一 Run 内的连续同形失败。前三次保留正常失败证据；第四次调用在 provider/workspace 副作用前以 `tool_loop_guard_triggered`、`recoveryAction=stop` 截断。实现不包含 provider 或模型特判。

验收报告中的“有效 ToolCall”会排除第二次及以后的相同失败，只报告 bounded fingerprint、stable code、重复上限、retry 数和 no-progress ratio，不输出参数或路径。

## 6. 存储与迁移

PostgreSQL 新写入通过 per-Run advisory transaction lock 分配 sequence，并由 `waggle_trace_sequence_claims(run_id, sequence)` 主键和数据库 trigger 对所有 insert/upsert 强制占位。历史重复 sequence 不重排，以避免改变已有审计游标；迁移为每个历史 pair 选择确定性 canonical claim，任何未来冲突都以唯一约束失败整个事务。

## 7. 验收

改动至少运行：

```powershell
corepack pnpm check
corepack pnpm tool-live:acceptance -- --repetitions 1 --skip-long --batch-id <id>
```

runner 在付费模型 Run 前先执行受控故障矩阵，并采集 Control Plane/PostgreSQL 峰值内存与 CPU、events/trace bytes 和 P50/P95。signal、uncaught exception 或 unhandled rejection 会先写 `interrupted.json`。5+1 soak 只能在静态合同、watcher fanout、资源门禁和单次 baseline 全绿后启动。
