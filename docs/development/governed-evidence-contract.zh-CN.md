# Governed Run Evidence 公共合同与前端接入

## 目标

`GET /waggle/v1/runs/:runId/governed-evidence` 是普通产品界面使用的受治理 Run Evidence 投影。它回答：Run 经历了哪些受治理阶段、最终结果和验证状态、发生过哪些 approval/policy 决策类别、是否有关联 Artifact/Changes，以及证据何时可用。

它不替代 Task history，也不复制 Timeline。旧 `/waggle/v1/runs/:runId/evidence`、`/trace`、ToolCall output 和 workspace operation bundle 继续属于 Developer Mode；普通界面不得从这些接口、`evidenceRef` 或自由文本自行推导 Evidence。

## 能力发现

`GET /waggle/v1/client/bootstrap` 暴露 `capabilities.governedRunEvidence = { version: "v1", maximumPageSize: 50 }`。客户端应先 feature-detect；能力缺失时保留现有 Task history/Artifact Center，不显示伪造或不完整的普通 Evidence。

## 请求与分页

```http
GET /waggle/v1/runs/{runId}/governed-evidence?actorRef={actorRef}&limit=20&cursor={opaqueCursor}
```

- `limit` 默认 20，范围 1-50。
- `cursor` 与 Run 和 caller narrowing scope 绑定；不得解析、拼接或跨 Run/actor 复用。
- `actorRef` 是可选 narrowing hint；部署认证/授权仍是权威。提供时必须同时匹配 Run 与 Session actor。
- 每页都重新读取 Run、Session、Project 状态并重新授权，不因先前页或本地缓存继续可用。

SDK 0.8.22：

```ts
const first = await client.runs.governedEvidence(runId, { actorRef, limit: 20 });

for await (const page of client.runs.governedEvidencePages(runId, { actorRef, limit: 20 })) {
  // Consume typed page.details. Do not parse cursor or status text.
}
```

## 响应语义

- `scope`：公开 Project/Session/Run resource refs，用于关联和服务端重新鉴权；普通 UI 不显示原始值。
- `status` / `summary.outcome`：`pending | succeeded | failed | cancelled | expired`。
- `summary.validation`：`pending | passed | failed | not_available`；不从自然语言总结推断。
- `createdAt` / `availableAt` / `availability`：证据创建、最新可用时间和 `partial | complete`。
- `summary.approvalCounts`：required/approved/denied/pending 聚合。
- `summary.policyCounts`：allowed/confirmationRequired/denied 聚合。
- `artifactCount` / `changeCount`：关联公开资源数量。
- `details`：稳定五类 union，按 `occurredAt` 和确定性顺序分页。

| `kind` | 稳定字段 | 前端用途 |
| --- | --- | --- |
| `stage` | `stage`, `status`, `occurredAt` | accepted/preparing/executing/governed_tool_use/waiting_for_approval/finalizing/terminal |
| `verification` | `category`, `status`, `count`, `occurredAt` | runtime_result/tool_execution/artifact_integrity/change_review |
| `decision` | `category`, `outcome`, `count`, `occurredAt` | approval/policy 类别聚合，不展示 reason、tool 或 payload |
| `artifact` | `resource="project_artifact_center"`, `artifactKind`, `status` | 进入 Artifact Center，并按顶层 Run scope 关联 |
| `change` | `resource="run_changes"`, `status` | 进入现有 Changes，并按顶层 Run scope 关联 |

Artifact/Changes 打开必须调用既有受治理接口重新鉴权。Evidence 只声明资源类别和数量，不携带 Artifact/ToolCall 内部定位、聊天附件、文件内容或本地缓存 authority。

## 生命周期与错误

| HTTP | error | 语义 |
| --- | --- | --- |
| 400 | `invalid_governed_evidence_request` | limit/actor query 无效 |
| 400 | `governed_evidence_cursor_invalid` | cursor 畸形、越界或不属于当前 Run/actor scope |
| 403 | `denied` | actor narrowing 不匹配 |
| 404 | `run_not_found` | Run 或公开 Project/Session 关系不可用 |
| 410 | `governed_evidence_gone` | Project/Session 已归档或撤权；应清除缓存并关闭详情 |

Retention 为 `project_lifecycle`。Project/Session 归档后 Evidence、Artifact/Changes 打开都 fail closed；旧 locator 不授予访问权。

## 脱敏保证

普通 Governed Evidence 不返回 prompt、thinking、模型输出、raw/private trace、audit、ToolCall ID/name/input/output、命令正文、failure reason、文件路径/内容、Workspace/Worker/Lease/Environment/Boundary ID、credential 或 provider body。

`redaction` 六个字段固定为 `false`：`secretsIncluded`、`promptsIncluded`、`rawTraceIncluded`、`toolPayloadsIncluded`、`fileContentIncluded`、`internalExecutionIdsIncluded`。它只描述当前响应，不授权读取 Developer bundle。

## 前端最小流程

1. feature-detect `governedRunEvidence.version === "v1"`。
2. 用户从当前 Run/Task history 打开时请求第一页；不要预取所有 Run。
3. 用 `summary` 渲染总览，用 `details` 渲染单一有界列表；不要复制 Timeline、Artifact Center 或 Changes。
4. 需要更多详情时跟随 `nextCursor`；cursor 不进入跨账号同步或 telemetry。
5. 点击 Artifact/Changes 时凭顶层 scope 进入既有受治理资源并重新请求。
6. 收到 403/404/410 时清除对应 Evidence cache，只保留 Run history 的泛化状态。
