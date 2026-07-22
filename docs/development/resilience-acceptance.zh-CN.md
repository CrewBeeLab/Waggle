# WCP-RESILIENCE-002 部署态 Retention 与长故障安全验收

本文定义 Waggle 在 development/test 部署中验证 Attention retention、Events/Attention/Active Task 读路径恢复、以及已接受 Run 唯一执行权威的专用入口。

该入口不是产品 capability，也不是生产 chaos API：Control Plane 不新增故障注入路由；故障由 runner 在主机侧启动的临时反向代理制造。`local-mock` runtime 默认关闭，仅允许在 `WAGGLE_DEPLOYMENT_ENV=development` 且 profile 为 `developer-lite` 或 `desktop-local` 时显式启用；release/server 配置会启动失败。

## 验收边界

runner 完成以下闭环：

1. 确认目标是独立的 `developer-lite + PostgreSQL` Compose project，且显式启用了 `local-mock`；不会读取模型 key。
2. 用无外部模型调用的确定性 Run 产生 retained Attention baseline。
3. 构造早于 retained baseline 的有效 opaque cursor，通过真实 HTTP 验证 `410 attention_cursor_expired` 和 `earliestCursor`，再验证 retained page 仍可重建。
4. 创建一个已接受、尚未执行的 Run；按 1/2/3/5 分钟顺序让 Events、Attention、Active Task GET 返回真实 `503`，每个窗口后恢复真实上游读取。
5. 故障期间不提交 execute/cancel；窗口结束后只提交一次 execute，验证原事件仍存在、sequence 无 gap/duplicate、只有一个公共 terminal、无重复 ToolCall/WorkspaceOperation 身份。
6. 先归档 Project 下所有 Session，再归档 Project，最后验证 Active Run、Session、Workspace 均为 0。

只验证纯 transport 故障时不要使用真实 Coding Plan/标准模型 Run。不要对共享的 `crewbeelab-waggle` project 执行本验收，也不要直接停止 Desktop 正在使用的 Control Plane。

## 从最新代码启动隔离部署

先从 Waggle 源码根目录构建最新 development package：

```powershell
corepack pnpm package:dev
```

进入生成的 `dist/packages/waggle-0.7.0-development`，在一个不继承模型 key 的独立 PowerShell 中启动专用 Compose project：

```powershell
Remove-Item Env:ZAI_API_KEY -ErrorAction SilentlyContinue
$env:WAGGLE_DEPLOYMENT_ENV = "development"
$env:WAGGLE_PROFILE = "developer-lite"
$env:WAGGLE_ACCEPTANCE_RUNTIME_ADAPTER = "local-mock"
$env:WAGGLE_HTTP_PORT = "18787"
$env:WAGGLE_POSTGRES_PORT = "15432"
docker compose -p crewbeelab-waggle-resilience up -d --build
docker compose -p crewbeelab-waggle-resilience ps
```

正式门禁默认执行 60/120/180/300 秒四个故障窗口：

```powershell
corepack pnpm resilience:acceptance
```

开发时可先跑 1/2/3/5 秒快速闭环；它只能证明接线和不变量，不能替代正式长故障证据：

```powershell
corepack pnpm resilience:acceptance -- --outages 1,2,3,5 --recovery-ms 250
```

可选参数：

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `--base-url` | `http://127.0.0.1:18787` | 隔离 Control Plane 地址 |
| `--compose-project` | `crewbeelab-waggle-resilience` | 必须匹配隔离 Compose project label |
| `--outages` | `60,120,180,300` | 逗号分隔的故障秒数；单段 1-600 秒，总计不超过 1800 秒 |
| `--poll-ms` | `1000` | 故障窗口内每类读路径的采样间隔 |
| `--recovery-ms` | `3000` | 两个故障窗口之间的健康间隔 |
| `--output-dir` | `.waggle/resilience/<timestamp>` | 本地报告目录 |

## 报告与隐私

`report.json` / `report.md` 只包含故障时间桶、HTTP 503 计数、恢复时延、retention 状态、sequence gap/duplicate、唯一 terminal、execute/cancel 数量、重复副作用数量和清理计数。

报告不包含 Project/Session/Run/Workspace/Event/ToolCall 标识、URL、prompt、credential、tool payload、文件路径或 private trace。runner 也不会查询、复制或输出 raw provider key。

## 清理

runner 会清理自身创建的 Project 资源；无论门禁是否通过，最后都应销毁隔离数据库和 workspace volume：

```powershell
docker compose -p crewbeelab-waggle-resilience down -v
Remove-Item Env:WAGGLE_ACCEPTANCE_RUNTIME_ADAPTER -ErrorAction SilentlyContinue
Remove-Item Env:WAGGLE_HTTP_PORT -ErrorAction SilentlyContinue
Remove-Item Env:WAGGLE_POSTGRES_PORT -ErrorAction SilentlyContinue
```

清理顺序固定为：归档 Session -> 归档 Project -> 验证 Active Run/Session/Workspace 为 0 -> `docker compose down -v`。不要复用或保留该 acceptance volume 作为开发数据。
