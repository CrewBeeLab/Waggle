# Active Task Snapshot 接入指南

Active Task Snapshot 是 Control Plane 提供的跨 Project 当前运行任务最小投影。它用于客户端冷启动或完整重启后，用一次有界分页重新发现仍在执行或等待确认的 Run，并为每个 Run 恢复独立的 Event watcher。

它不是第二套 RunEvent、任务历史、消息列表或服务端 lease。终态仍由 Run detail、RunEvent 与 [Task Attention Feed](./task-attention-feed.zh-CN.md) 收敛。

## HTTP 合同

```http
GET /waggle/v1/active-tasks?cursor=<opaque>&limit=50&actorRef=<optional>
```

- `cursor`：可选的不透明续页游标，只能保存并原样回传。
- `limit`：可选，默认 `50`，范围 `1..100`。
- `actorRef`：可选收窄条件，不是认证凭据，也不授予访问权。

响应示例：

```json
{
  "items": [
    {
      "projectId": "project_...",
      "sessionId": "session_...",
      "runId": "run_...",
      "status": "running",
      "updatedAt": "2026-07-22T05:30:00.000Z",
      "requiresAction": false,
      "eventSequence": 18
    }
  ],
  "snapshotAt": "2026-07-22T05:31:00.000Z",
  "nextCursor": "eyJ2IjoxLCJzIjoiLi4uIn0",
  "hasMore": true
}
```

## 规范状态

| status | Run 状态来源 | requiresAction |
| --- | --- | --- |
| `queued` | `created`、`worker_scheduled` | `false` |
| `starting` | Project/Workspace/Session/package/permission/context 等启动解析阶段 | `false` |
| `running` | `running`、`waiting_for_tool` | `false` |
| `waiting_confirmation` | `waiting_for_confirmation` | `true` |

`reconnecting` 是客户端传输状态，不是服务端 Run 生命周期真相，因此不进入此合同。终态 Run 不在 snapshot 中；它们由 Attention Feed 和现有 Run/Event API 表达。

## 稳定分页语义

首次请求由服务器确定 `snapshotAt`。续页 cursor 绑定该时间，并按不可变的 `createdAt + runId` 顺序推进：

1. `hasMore=true` 时使用 `nextCursor` 继续读取。
2. 同一分页序列不会包含 `snapshotAt` 之后创建的新 Run；它们在下一次无 cursor 刷新时出现。
3. active Run 的状态或 `updatedAt` 变化不会改变分页位置。
4. Run 进入终态、Project 归档、Session 归档、actor 事实不匹配或当前 caller 撤权后，会按当前事实立即从后续页消失。稳定分页不冻结授权，也不保留已经失效的任务。
5. `GET` 不执行 Run、不取消 Run、不建立 lease、不确认审批，也不产生 read/ack 副作用。

cursor 仅用于续页，不承载权限。格式错误返回 `HTTP 400 active_task_cursor_invalid`。

## 冷启动恢复流程

```ts
for await (const page of client.activeTasks.pages({ limit: 50 })) {
  for (const task of page.items) {
    watchRun(task.runId, { afterSequence: task.eventSequence });
  }
}
```

推荐流程：

1. 检查 bootstrap capability `activeTaskSnapshot=true`。
2. 不传 cursor 调用 `activeTasks.pages()`，读取完整 snapshot；不要按 Project fanout 查询 Session。
3. 为每个 item 建立独立 RunEvent watcher，从 `eventSequence` 之后续传。snapshot 已给出当前规范状态，客户端不需要为了重建摘要重放旧 payload。
4. watcher 用现有有序 Events 收敛运行状态；waiting confirmation 的详情继续读取现有 confirmation API。
5. Run 终态后释放 watcher，并由 Attention Feed 负责关闭期间终态发现和设备级未读体验。
6. 周期性或窗口恢复时可重新读取一个新 snapshot，移除已经不再出现的 active watcher；不要自动 execute、cancel、ack 或重跑 Run。

SDK 也支持单页读取：

```ts
const page = await client.activeTasks.list({ limit: 50, actorRef });
```

## 可见性与认证边界

每次读取都按当前记录重新验证：

- Project 存在且为 `active`；
- Session 未归档，且 Run/Session/Project 关联一致；
- Run 与 Session actor 一致；
- 提供 `actorRef` 时，Run actor 与该值一致。

当前通用 caller 认证/授权插件仍是预留能力。`actorRef` 只能进一步收窄结果，不能代替认证。生产多租户部署必须由认证插件或可信上游网关建立 caller 的 Project/Run 可见性。

## 隐私边界

每项只返回定位 ID、规范状态、更新时间、动作布尔值和 Event sequence，不返回：

- prompt、Session title、消息或模型输出；
- RunEvent payload、工具参数/输出、文件、diff 或 Evidence；
- API key、credential ref 值或私有 RunPermissionBoundary；
- 审批 reason、命令或业务 effect 详情。

普通模式不应直接展示内部 ID。这些 ID 只用于 watcher 建立、精确导航和受控开发诊断。
