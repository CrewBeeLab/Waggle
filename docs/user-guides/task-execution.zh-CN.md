# 通过 CLI 或 HTTP 执行 Waggle 任务

需要在客户端完整重启后恢复跨 Project 的运行中任务时，使用 [Active Task Snapshot 接入指南](./active-task-snapshot.zh-CN.md)；需要恢复关闭期间新增的待审批或终态任务时，使用 [Task Attention Feed 接入指南](./task-attention-feed.zh-CN.md)。Session summary 不能替代这两个全局合同。

本文说明如何通过命令行或直接 HTTP 请求提交并执行 Waggle 任务。以下示例假设 Control Plane 已在 `http://127.0.0.1:8787` 运行。

当你需要验证 Waggle 能否创建 AgentRun、驱动 runtime loop、通过 Tool Proxy 调用工具、stream 事件并查看 evidence 时，使用这篇文档。

## 开始前检查

确认 Control Plane 可访问：

```bash
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/compatibility
```

执行需要真实模型的任务前，请先配置模型凭据。推荐方式见 [model-configuration.zh-CN.md](./model-configuration.zh-CN.md)：

- 使用 `ZAI_API_KEY` 这类环境变量引用；
- 使用 `waggle connect` 写入 CLI / Desktop 本机 auth fallback；
- 本地交互客户端可以用 per-run `modelRequest.credential.inline_api_key`，并设置 `persist=false`。

不要把真实 provider key 写入 git、文档、run metadata 或 shell 历史示例。

## CLI 路径

Waggle CLI 是 HTTP-first 的：本地模式连接 localhost Control Plane sidecar 或已有 Control Plane URL。

### 配置模型 Provider

使用环境变量引用：

```bash
export ZAI_API_KEY="..."
waggle connect zai --env ZAI_API_KEY --base-url https://open.bigmodel.cn/api/coding/paas/v4
```

或把 key 保存到本机 auth fallback，不提交原始 key：

```bash
waggle connect zai --api-key-file ./zai-api-key.txt --base-url https://open.bigmodel.cn/api/coding/paas/v4
```

### 创建或打开 Project

本地目录项目：

```bash
waggle project open . --template desktop-default --server http://127.0.0.1:8787
```

查看已有 Project：

```bash
waggle project list --server http://127.0.0.1:8787
```

之后可以在命令中传 `--project-id <projectId>`。

### 执行任务

`waggle run` 默认会创建 run、执行 run，并通过 SSE watch 事件；如需 polling，可传 `--stream polling`。

```bash
waggle run "Say hello from Waggle and include the current project name." \
  --package waggle.default-assistant \
  --server http://127.0.0.1:8787 \
  --trace \
  --permission
```

常用参数：

| 参数 | 用途 |
| --- | --- |
| `--project <path>` | 为本地目录解析或创建 Project。 |
| `--project-id <projectId>` | 使用已有 Project。 |
| `--package <agentPackageId>` | 选择 AgentPackage。除非已配置 `WAGGLE_AGENT_PACKAGE_ID` 或 CLI 默认值，否则必填。 |
| `--stream sse\|polling` | 选择事件流模式。 |
| `--format text\|json\|ndjson` | 控制输出格式。 |
| `--no-execute` | 只创建 run；稍后用 HTTP 或其他 client 执行。 |
| `--non-interactive` | 需要确认时停止，而不是交互式询问。 |
| `--auto-deny` | 自动拒绝待确认操作。 |

查询 run：

```bash
waggle run status <runId> --server http://127.0.0.1:8787
waggle run watch <runId> --server http://127.0.0.1:8787
waggle trace <runId> --server http://127.0.0.1:8787
waggle evidence <runId> --server http://127.0.0.1:8787
waggle permission <runId> --server http://127.0.0.1:8787
```

批准或拒绝待确认操作：

```bash
waggle confirm <runId> --confirmation <confirmationId> --decision approve --server http://127.0.0.1:8787
```

## HTTP 路径

推荐的公开调用链路是 Project-first：

1. 创建或 upsert Project。
2. 用 `POST /waggle/v1/projects/:projectId/runs` 创建 run。
3. 用 `POST /waggle/v1/runs/:runId/execute` 执行 run。
4. watch events 或读取 evidence。

### 创建 Direct Mode Project

```bash
curl -sS -X POST http://127.0.0.1:8787/waggle/v1/projects \
  -H "Content-Type: application/json" \
  -d '{
    "displayName": "CLI HTTP Smoke",
    "templateId": "desktop-default",
    "metadata": {
      "labels": ["desktop", "managed-workspace"]
    },
    "filesystem": {
      "driver": "managed_workspace",
      "placement": "server_managed",
      "accessMode": "staged_write",
      "shellMode": "ask"
    },
    "policy": {
      "memorySharing": "within_project",
      "artifactSharing": "within_project",
      "defaultAccessMode": "staged_write",
      "confirmation": {
        "defaultDecision": "ask",
        "destructiveWrite": "ask",
        "shellCommand": "ask",
        "businessEffect": "ask"
      },
      "capabilities": {
        "filesystem": "staged_write",
        "shell": "ask",
        "network": "deny"
      }
    }
  }'
```

PowerShell：

```powershell
$projectBody = @{
  displayName = "CLI HTTP Smoke"
  templateId = "desktop-default"
  metadata = @{ labels = @("desktop", "managed-workspace") }
  filesystem = @{
    driver = "managed_workspace"
    placement = "server_managed"
    accessMode = "staged_write"
    shellMode = "ask"
  }
  policy = @{
    memorySharing = "within_project"
    artifactSharing = "within_project"
    defaultAccessMode = "staged_write"
    confirmation = @{
      defaultDecision = "ask"
      destructiveWrite = "ask"
      shellCommand = "ask"
      businessEffect = "ask"
    }
    capabilities = @{
      filesystem = "staged_write"
      shell = "ask"
      network = "deny"
    }
  }
} | ConvertTo-Json -Depth 8

$project = Invoke-RestMethod -Method Post `
  -Uri "http://127.0.0.1:8787/waggle/v1/projects" `
  -ContentType "application/json" `
  -Body $projectBody

$projectId = $project.project.projectId
```

外部产品或幂等接入场景可以使用 `POST /waggle/v1/projects:upsert` 并传 `externalRef`。

### 创建 Run

```bash
PROJECT_ID="prj_..."

curl -sS -X POST "http://127.0.0.1:8787/waggle/v1/projects/${PROJECT_ID}/runs" \
  -H "Content-Type: application/json" \
  -d '{
    "agentPackageId": "waggle.default-assistant",
    "actorRef": "user:local",
    "input": {
      "task": "Run a short Waggle smoke task and summarize the result.",
      "surface": "http-example",
      "mode": "direct"
    },
    "runOptions": {
      "idempotencyKey": "http-example-001"
    },
    "modelRequest": {
      "providerId": "zai",
      "modelId": "glm-5.2",
      "baseUrl": "https://open.bigmodel.cn/api/coding/paas/v4",
      "credential": {
        "type": "env_ref",
        "envKey": "ZAI_API_KEY"
      }
    }
  }'
```

PowerShell：

```powershell
$runBody = @{
  agentPackageId = "waggle.default-assistant"
  actorRef = "user:local"
  input = @{
    task = "Run a short Waggle smoke task and summarize the result."
    surface = "http-example"
    mode = "direct"
  }
  runOptions = @{
    idempotencyKey = "http-example-001"
  }
  modelRequest = @{
    providerId = "zai"
    modelId = "glm-5.2"
    baseUrl = "https://open.bigmodel.cn/api/coding/paas/v4"
    credential = @{
      type = "env_ref"
      envKey = "ZAI_API_KEY"
    }
  }
} | ConvertTo-Json -Depth 8

$run = Invoke-RestMethod -Method Post `
  -Uri "http://127.0.0.1:8787/waggle/v1/projects/$projectId/runs" `
  -ContentType "application/json" `
  -Body $runBody

$runId = $run.runId
```

说明：

- 只有当 Project 有默认 package binding，或服务端可以解析内置低权限默认包时，才可以省略 `agentPackageId`。
- `agentId` 可选；如果传入，必须是可由 run request 启动的 agent。
- `modelRequest.credential.type = "env_ref"` 表示 Control Plane 进程或容器内必须存在该环境变量。
- 本地交互 client 如使用 `credential.type = "inline_api_key"`，必须设置 `persist=false`；Control Plane 会转换为 run-scoped secret reference，并在公开 evidence 中脱敏。

Run 创建与执行是两个明确阶段：

1. 创建接口完成 Session/package/provider/model/policy 解析，持久化 Run、Boundary、创建 Evidence 与用户输入，最后发布 queue record；成功响应为 `201`，状态是 `worker_scheduled`。此阶段不调用模型，也不会等待模型输出。
2. `POST /waggle/v1/runs/{runId}/execute` 才声明执行意图并驱动该已排队 Run。调用方也可以让独立 RunnerWorker 领取队列，但不能同时在客户端实现第二套 agent loop。

创建请求必须使用稳定 `idempotencyKey`。如果客户端在收到创建响应前发生网络超时，应使用**完全相同的请求和同一个 key**重试创建，再对返回的同一个 Run 调用 `/execute`；不要生成新 key，也不要仅凭 UI 超时猜测创建失败。同一 key 配合不同请求会返回 `409 idempotency_conflict`。Control Plane 会合并同一进程内并发的相同创建，并在 creation evidence 完成后才把 Run 发布给 worker，避免执行与创建应答争用未完成状态。

已接受但一直没有 execute intent 的 Run 受创建时 `RunPermissionBoundary.expiresAt` 约束，默认 900 秒。deadline 后 reaper 会将仍处于 `worker_scheduled + queue.queued` 的 Run 唯一收敛为 `run.expired`，reason=`run_execute_intent_expired:<ttl>ms`，并同步 queue、Session、Attention 与 Evidence。客户端不能在 deadline 后 execute 或复活该 Run；确认仍需执行时，应显式创建新 Run。服务端只做终态迁移，不删除历史数据。

### 执行 Run

```bash
curl -sS -X POST "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/execute" \
  -H "Content-Type: application/json" \
  -d '{
    "workerId": "manual_http_worker",
    "poolId": "manual_http_pool"
  }'
```

PowerShell：

```powershell
$execute = Invoke-RestMethod -Method Post `
  -Uri "http://127.0.0.1:8787/waggle/v1/runs/$runId/execute" `
  -ContentType "application/json" `
  -Body (@{ workerId = "manual_http_worker"; poolId = "manual_http_pool" } | ConvertTo-Json)
```

`/execute` 是 Control Plane 拥有的执行触发点。它驱动 PI/OpenCode-style agent loop 直到 terminal，所有工具调用都经过 Waggle Tool Proxy 与 RunPermissionBoundary，并写入 trace / audit / evidence。

### 监听事件

回放事件：

```bash
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/events?includeDeveloperEvents=true"
```

打开 SSE：

```bash
curl -N "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/events/stream"
```

按 sequence 续传：

```bash
curl -N -H "Last-Event-ID: 12" "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/events/stream"
```

### 查看结果和 Evidence

```bash
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/trace"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/tool-calls"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/permission-decisions"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/run-permission-boundary"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/evidence"
```

### 处理确认请求

有些工具不会立即执行，而是返回确认请求。读取待确认项：

```bash
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/confirmations"
```

对于 Direct Mode shell ask 这类由 Waggle 管理的工具权限确认，Control Plane 会持久化 `confirmation.required`，把 Run 状态切换为 `waiting_for_confirmation`，并暂停原始工具调用。原 `POST /runs/:runId/execute` 请求会在确认、取消或超时后才结束；UI 可以让该请求在后台等待，同时通过另一条连接监听事件并提交决定。

批准或拒绝某个 confirmation：

```bash
curl -sS -X POST "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/confirmations/${CONFIRMATION_ID}/decide" \
  -H "Content-Type: application/json" \
  -d '{
    "decision": "confirmed",
    "confirmedBy": "user:local"
  }'
```

CLI 中的 `approve|deny` 是交互层用语；直接 HTTP 调用时，请使用 Control Plane confirmation API 的 `confirmed`、`rejected`、`edited` 或 `expired`。

`confirmed` 会恢复同一个 Run，并且只执行一次原始工具调用；`rejected` 会把 denied 工具结果交回 agent loop，且不会执行该操作。重复提交相同决定是幂等的；提交冲突的第二个决定会返回 `409 confirmation_already_decided`。客户端重连后应从 `/confirmations` 与 `/events` 重建审批界面，不要为待确认操作创建新的 Run 或工具调用。

对于 `staged_write` 下的 `workspace.patch` 与 `workspace.revert`，确认前必须审阅不可变 diff 快照。从 confirmation 的 `diffRef.diffId` 取出 ID，再读取 summary 和每个文件：

```bash
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/diffs/${DIFF_ID}"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/diffs/${DIFF_ID}/files/${FILE_PATH}"
```

summary 包含文件状态、增删行数、hash 与 `contentAvailability`；文件接口为可审阅文本变更返回有界 before/after 内容。secret path 会 fail closed；二进制与超限内容返回明确的 unavailable 元数据。只在全部 changed file 均为 `available` 时启用批准，否则服务端返回 `409 DIFF_NOT_READY`。`confirmed` 会在校验当前 before-hash 后应用已审阅的同一快照，`rejected` 保持工作区不变；重连回放返回相同的 `diffId` 与 `snapshotHash`。

`workspace.patch.patchText` 支持标准 unified diff（推荐），包括 `--- a/path`、`+++ b/path` 和一个或多个 `@@` hunk；为兼容已有调用，仍支持旧的 `*** Begin Patch` envelope。空补丁、非法补丁或无法应用的 hunk 会形成终态 failed / denied ToolCall，绝不会投影为 succeeded。模型收到 `isError=true` 的错误结果，且 `/tool-calls`、RunEvent 回放与 Evidence 对结果保持一致。

## 常见失败

| 现象 | 常见原因 | 处理 |
| --- | --- | --- |
| 模型 provider 返回 `401` | provider key 缺失、过期，或 Control Plane 进程 / 容器内不可见。 | 重新 `waggle connect`，在运行中的进程 / 容器里设置环境变量，或传 run-scoped inline credential 且 `persist=false`。 |
| `run.failed` 的 `category=quota` | Provider 账号余额或资源包不可用；`providerCode` 可能为 `1113`。 | 检查对应 Connection 的 Provider 账号，不要自动切换到另一个 Connection。 |
| `category=rate_limit/connection/timeout` 且 `retryable=true` | Provider 限流、区域端点暂时不可达或请求超时。 | 按退避策略重试同一显式 Connection；先用 `model:endpoint-smoke` 区分 HTTP/auth 与连接失败。 |
| `category=output_limit`、`code=model_output_limit_reached` | Provider 在完整回答前达到本次 Run 的输出 token 上限。 | 缩小任务范围，或在确认模型能力和成本后显式提高 `modelRequest.settings.maxOutputTokens`；不要把截断回答当作成功，也不要盲目重试相同请求。 |
| `category=invalid_response/adapter` | Provider 响应不兼容，或 RuntimeAdapter 内部失败。 | 不要盲目重试；查看服务端诊断并确认 Provider kind/model 配置。 |
| `workspace_shell_requires_local_filesystem` | workspace 没有具体 local / managed filesystem root。 | 使用 `desktop-default`，或绑定 `managed_workspace` / `process_local`，并检查 `/projects/:id/filesystem`。 |
| `shell_policy_default_deny` | Project 或 filesystem binding 的 shell mode 是 `deny`。 | Direct Mode 使用 `templateId: "desktop-default"`，或绑定 `shellMode: "ask"` / `allow`。 |
| `tool.call.denied` | RunPermissionBoundary 或 AgentPackage policy 未放行该工具。 | 查看 `/run-permission-boundary`、`/permission-decisions` 和 AgentPackage allowed tools。 |
| Run 一直 queued | 没有 worker 执行，或只用了 `--no-execute` 创建 run。 | 调用 `POST /waggle/v1/runs/:runId/execute`，运行 `waggle run watch`，或启动调用 `/workers/:workerId/execute-next` 的 worker。 |
| UI 事件不完整 | client 漏了 SSE frame，或完成后才打开页面。 | 回放 `/events?afterSequence=<n>`，或直接读取 `/trace` 与 `/evidence`。 |

模型失败的恢复判断以 Run detail、Event、Trace/Evidence 中一致的 `code/category/retryable` 为准。`message/reason` 是规范化安全文本，不包含 Provider 原始响应正文。

默认助手的普通短任务使用 Low reasoning 时，本地开发延迟目标为 300 秒，普通任务验收观察上限为 600 秒；前者用于报告回归，二者都不是 Provider SLA。运行期间只要事件持续推进，客户端应继续观察同一个 Run。120 秒无进展 watchdog 与 Project 默认 900 秒硬上限由服务端负责，前端超时不能成为重复创建 Run 的依据。

## 选择 CLI、HTTP 还是 SDK

| 入口 | 适用场景 |
| --- | --- |
| CLI | 本地开发 smoke test、一次性任务、诊断、Direct Mode 交互。 |
| HTTP | 外部产品后端接入、跨语言自动化、curl / PowerShell 诊断、显式 create / execute / watch 流程。 |
| `@crewbeelab/waggle-sdk` | TypeScript / JavaScript client，需要 typed HTTP methods、event reducer、Provider helper utilities。 |

Client 负责提交任务和展示事件；Control Plane 负责执行、工具治理、确认和 evidence。
