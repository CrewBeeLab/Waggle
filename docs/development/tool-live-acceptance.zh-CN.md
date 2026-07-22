# 复杂编程任务与高频工具调用验收

本文定义 `WCP-TOOL-LIVE-001` 的可重复验收方法。目标不是证明模型偶尔能完成一次任务，而是证明 Waggle 在真实模型、多轮工具调用、确认暂停、失败恢复和 SSE 断线续传下，仍能保持唯一执行、可恢复状态与一致证据。

## 验收边界

验收使用专用 AgentPackage `waggle.tool-live-coding-agent` 和隔离的 managed workspace。fixture 位于：

- `examples/tool-live-agent-package/agent.package.json`
- `examples/tool-live-fixture/TASK.md`
- `examples/tool-live-fixture/TASK-LONG.md`
- `examples/tool-live-fixture/verification/standard.mjs`
- `examples/tool-live-fixture/verification/long.mjs`

标准任务只允许修改 `src/`、`test/` 和 `docs/retry-contract.md`；长链任务额外允许 `bin/` 和 `docs/extended-contract.md`。不得创建 workspace 根目录 helper、runner 或 debug 文件。

fixture 的基础测试必须先通过。以 `contract:` 和 `extended-contract:` 开头的测试初始为 `test.skip`；Agent 必须先激活测试并取得失败证据，再修改实现。独立 verifier 不暴露给 Agent 的执行流程，用于发现“自建测试通过但合同仍缺失”的情况。

## 运行方式

先按本工作区标准方式从当前源码重建并部署 development package：

```powershell
corepack pnpm package:dev
cd dist/packages/waggle-0.7.0-development
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

确认 Windows User 环境已配置模型凭据，但不要输出凭据内容。回到 Waggle 源码根目录运行：

```powershell
corepack pnpm tool-live:acceptance -- --batch-id <batch-id> --output .waggle/tool-live/<batch-id>
```

默认执行 5 个标准独立样本和 1 个长链样本。快速预检：

```powershell
corepack pnpm tool-live:acceptance -- --repetitions 1 --skip-long --batch-id <preflight-id>
```

输出包括脱敏的逐样本 JSON、总 `report.json`、`report.md` 和本地 `desktop-review-fixture.json`。总报告只展示哈希后的 Project、Session 和 Run 引用；review fixture 只包含完成复核所需的 opaque 资源 ID、case 名称和 AgentPackage ID/version，不包含 raw credential、用户任务内容或 private trace。`.waggle/tool-live/` 是本地验收证据目录，不应提交原始运行数据或 review fixture。

默认模式先捕获 `Project -> Session -> Run -> AgentPackage version` 关系，再依次归档 Project 下的 Session、归档 Project（连同 managed workspace 生命周期），最后验证 active Run、Session、Workspace 均为 0。这样即使资源已清理，交付报告仍能审计本次关系与清理结果。

需要 Desktop 从 Session-first 产品路径复核真实样本时，显式延迟清理：

```powershell
corepack pnpm tool-live:acceptance -- --repetitions 1 --skip-long --keep-projects --batch-id <review-id>
```

此时 `desktop-review-fixture.json` 保留可查询的 Project、Session、Run 和 AgentPackage version 坐标，`report.json` / `report.md` 只保留哈希引用，并明确显示 `retained_for_desktop_review`，不会把未清理资源误报为 0。Desktop 复核完成后必须按以下顺序清理：

1. 通过 `GET /waggle/v1/projects/:projectId/sessions` 枚举专用验收 Project 的全部 Session，并逐一调用 `POST /waggle/v1/projects/:projectId/sessions/:sessionId/archive`；
2. 调用 `POST /waggle/v1/projects/:projectId/archive` 归档 Project；
3. 复查 Session Runs 和 development workspace surface，确认 active Run、Session、Workspace 均为 0；
4. 在交付记录中注明 Desktop 已完成复核、清理时间和零遗留结果。

不要对用户 Project 使用该流程，也不要把 fixture 内容复制到公开 issue、日志或产品 UI。`--keep-projects` 只用于短期、专用验收 Project；复核无人接手时使用默认即时清理模式。

## 通过条件

每个标准样本至少 20 个有意义 ToolCall，长链至少 30 个，且至少包含 5 种工具。每个 ToolCall 必须恰好有一个 `tool.call.started` 和一个 terminal event；ToolCall、RunEvent、trace、audit、Run、Session 和 Evidence 的 ID、状态与顺序必须一致。

还必须满足：

- 只提交一次 execute 意图，Run 只有一个 terminal event；
- RunEvent 和 trace sequence 严格递增，事件 ID 唯一，无 gap；
- 先有失败测试，再有通过测试；最终完整测试和独立 verifier 通过；
- diff 只包含 allowed paths，最终摘要与测试、diff、terminal evidence 一致；
- 首次 SSE 主动断开后按 sequence 恢复，合并结果与 REST replay 完全一致；
- confirmation 暂停后恢复同一 Run，不重放已完成副作用；
- 每个样本清理后 active Run、Session、Workspace 均为 0。

## 故障矩阵

| 场景 | 注入点 | 预期 |
| --- | --- | --- |
| Provider 瞬态读失败 | `HttpProductToolProviderClient` 的 retry-safe HTTP failure | 仅对 retry-safe 调用重试，最终结果与审计一致 |
| 写入确认 | `shell.exec` / `workspace.patch` ask 决策 | Run 进入 `waiting_for_confirmation`，记录决定后恢复同一 ToolCall/Run |
| 策略或 schema deny | Permission Guard、protected tool、无效输入 | 产生 denied terminal ToolCall，不调用 provider、不产生副作用 |
| 大输出 | shell stdout/stderr 上限 | 输出有界且标记 truncated，公开 preview/audit/evidence 不泄露原始内容 |
| SSE 断线 | 首段消费后关闭，再使用 `afterSequence` 恢复 | 无重复、无遗漏，并包含唯一 terminal event |
| worker/lease 丢失 | LocalRunExecutionService watchdog | 无 checkpoint 时不重放副作用，Run 收敛到唯一持久终态 |

受控矩阵的主要回归文件是 `test/runtimeToolExecutor.test.mjs`、`test/sessionRunLifecycle.test.mjs`、`test/controlPlaneApp.test.mjs` 和 `test/runEventSseStream.test.mjs`。

## 存储与恢复要求

trace 是按 Run 查询的高基数历史数据。业务路径不得调用全量 `traceEvents.list()` 后在进程内过滤。`RunTraceEventRepository.query({ runIds, types })` 必须由 PostgreSQL/SQLite 下推查询；PostgreSQL 使用 run/sequence 和 type/timestamp 索引。

SSE 不能只根据 Run status 立即关闭：terminal status 可能先于 terminal event 对查询可见。服务端在看到 terminal status 但尚未写出 terminal event 时继续短暂 drain，最多 5 秒，然后才关闭连接。

Run terminal transition 使用 compare-and-set。取消、超时、成功和失败竞争时，只有一个调用者能赢得 terminal transition 并发布 terminal evidence；其他调用者读取既有终态，不重复发布。

## 2026-07-22 验收结果

最终有效标准样本为 5/5 通过：工具调用数分别为 41、85、60、109、76，共 371 次；每轮 5 到 7 种工具；耗时 P50 为 266817 ms，P95 为 450163 ms。确认恢复共 54 次。所有样本 event gap、trace gap、重复副作用和遗留资源均为 0。

修正版长链 1/1 通过：81 次工具调用、5 种工具、23 次确认、耗时 300776 ms；63 executed、15 failed、3 denied；独立 verifier、allowed paths、SSE、最终测试和清理全部通过。

正式探索批次还暴露并修复了以下问题：

1. 61,914 条 trace、约 95 MB 历史被多个 API 全量读取，导致 package/setup 请求悬挂。修复为 indexed trace query，并将 active-task、attention、project/session、runtime confirmation 和 evidence 路径全部改为受限查询。
2. PostgreSQL sequence 生成必须在显式事务与 Run advisory lock 后读取新 snapshot；否则并发 append 会产生重复 sequence。
3. cancel/runtime 竞争会重复 terminal evidence；修复为存储层 terminal compare-and-set。
4. structured patch 的 colonless header 曾被解析为空；parser 现兼容标准 header 变体并返回结构化格式提示。
5. SSE 曾在 terminal event 可见前因 Run terminal status 关闭，造成恢复集合少 1 条；修复为 terminal drain。
6. 首版 fixture 缺少可激活合同测试，模型可能漏实现模块但自建测试仍绿；改为 skipped contract tests 加独立 verifier。

## 前端和其他调用方

调用方只依赖公共 Run、Events、ToolCall、Confirmation、Session 和 Evidence API。客户端断线后应使用最后 sequence 恢复同一 Run；同步 execute 请求断开不代表 Run 失败，也不能成为第二次 execute 的依据。

UI 可以展示工具 started/terminal、确认、测试与 diff 摘要，但不得从开发者 trace 推导第二套 Run 状态。Run terminal、Session history 和 Evidence 以 Control Plane 持久状态为权威。

后续加固新增了 `run.progress`、`ToolFailure`、SSE 增量投影和 loop guard 公共合同，详见 [Run 进度与工具失败公共合同](./run-progress-tool-failure-contract.zh-CN.md)。对应 SDK 最低版本为 `@crewbeelab/waggle-sdk@0.8.21`。
