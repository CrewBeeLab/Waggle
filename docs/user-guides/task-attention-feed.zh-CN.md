# Task Attention Feed 接入指南

Task Attention Feed 是 Control Plane 提供的任务级、可续传、隐私有界增量视图。它用于让 Desktop 或其他客户端在关闭、断网或切换 Project 后重新发现需要关注的任务，不承担消息时间线、审批详情或服务端已读状态的职责。

客户端重启后发现仍在 queued/starting/running 的 Run，应使用 [Active Task Snapshot](./active-task-snapshot.zh-CN.md)。Snapshot 表达当前 active 集合，Attention Feed 表达待关注增量和终态；二者不复制 RunEvent。

## 适用场景

- 客户端关闭期间 Run 完成，重启后按 cursor 获取新增结果。
- 一个客户端聚合多个 Project 的待审批和终态任务。
- 网络重连、重复请求或事件 replay 后稳定去重。
- 每台设备在本地维护 read/unread，不把 GET 请求当成隐式已读。

Session summary 只描述一个 Session 当前最新 Run，无法证明某客户端离线期间发生了哪些增量，也无法定义跨 Project 的稳定 unread/dedupe 语义，因此不能替代本 Feed。

## HTTP 合同

```http
GET /waggle/v1/attention?afterCursor=<opaque>&limit=50&actorRef=<optional>
```

- `afterCursor`：可选，不透明且排他的续传游标。客户端只能保存并原样回传，不能解析或构造业务含义。
- `limit`：可选，默认 `50`，范围 `1..100`。
- `actorRef`：可选的结果收窄条件，不是认证凭据，也不授予访问权。

响应示例：

```json
{
  "items": [
    {
      "id": "attn_...",
      "cursor": "eyJ2IjoxLCJ0IjoiLi4uIn0",
      "projectId": "project_...",
      "sessionId": "session_...",
      "runId": "run_...",
      "kind": "completed",
      "occurredAt": "2026-07-22T04:00:00.000Z",
      "requiresAction": false,
      "title": "Task completed",
      "status": "succeeded"
    }
  ],
  "nextCursor": "eyJ2IjoxLCJ0IjoiLi4uIn0",
  "hasMore": false,
  "retention": {
    "mode": "source_event_history",
    "earliestCursor": "...",
    "latestCursor": "..."
  }
}
```

| kind | 规范来源 | requiresAction |
| --- | --- | --- |
| `approval_required` | `confirmation.required` | 仅当前 Run 仍等待且 confirmation 未解决时为 `true` |
| `completed` | `run.succeeded` 与当前 Run 状态 | `false` |
| `failed` | `run.failed` 与当前 Run 状态 | `false` |
| `cancelled` | `run.cancelled` 与当前 Run 状态 | `false` |
| `expired` | `run.expired` 与当前 Run 状态 | `false` |

终态不从模型文本或消息内容推断。审批详情仍以 `/waggle/v1/runs/:runId/confirmations`、`/waggle/v1/confirmations/:confirmationId` 及其他受治理公开视图为权威；Feed 只负责发现和路由。

## Cursor、分页和去重

1. 首次读取不传 `afterCursor`。
2. 保存响应的 `nextCursor`，不要使用数组下标、时间戳或 `runId` 自建游标。
3. `hasMore=true` 时继续用 `nextCursor` 拉取下一页。
4. `hasMore=false` 时仍应保存 `nextCursor`，它是本次扫描到的高水位；后续增量读取从这里恢复。
5. 用 `item.id` 做稳定逻辑去重。重复的 confirmation/terminal source event 不会产生新的逻辑 item。

相同请求可重复读取并得到相同顺序和 item ID。`GET` 没有 read/unread 副作用。首版不提供服务端 acknowledgement；各设备可用 `item.id` 保存有界已读墓碑。

SDK 用法：

```ts
const page = await client.attention.list({ afterCursor, limit: 50 });

for await (const nextPage of client.attention.pages({ afterCursor, limit: 50 })) {
  consume(nextPage.items);
  afterCursor = nextPage.nextCursor;
}
```

## 保留窗口

当前模式为 `source_event_history`，Feed 从持久化规范 RunTraceEvent 投影，不复制第二份消息或审批 payload。若请求 cursor 早于服务端仍保留的最早 source event，返回 `HTTP 410 Gone`：

```json
{
  "error": "attention_cursor_expired",
  "earliestCursor": "..."
}
```

客户端收到 `410` 后必须把它作为明确的增量缺口处理：刷新当前 Project/Session 状态并重新建立本地基线，不能静默假设没有新任务。

## 可见性和权限边界

每次读取都会重新验证当前记录关系，只有以下条件同时成立才返回 item：

- Project 仍存在且状态为 `active`；
- Run、Session、Project 的关联一致；
- Run 与 Session 的 actor 一致；
- 提供 `actorRef` 时，Run actor 与该值一致。

Project 归档后，旧 item ID 或 cursor 不能继续读取该 Project 的条目。cursor 只定位增量位置，不承载授权。

当前 Control Plane 的通用调用者认证/授权插件仍是预留能力，`actorRef` 只是收窄条件，不能代替部署层认证。生产部署必须由认证插件或上游可信网关建立调用者身份和 Project/Run 可见性；在这项能力完成前，不应把多租户隔离声明为已完成。

## 隐私边界

Feed 只返回固定短标题、规范状态和路由 ID，不返回：

- prompt 或模型原文；
- 原始 RunEvent/RunTraceEvent payload；
- 文件内容、diff、tool input/output；
- API key、凭据引用值或私有 RunPermissionBoundary；
- 审批 reason、命令或业务 effect 详情。

客户端普通模式也不应直接展示内部 ID；这些 ID 用于精确导航、去重和开发诊断。
