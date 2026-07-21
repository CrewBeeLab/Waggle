# Artifact Center 公共合同与前端接入说明

本文描述 Waggle `WCP-ART-019` 的最小公共合同，供 Desktop 和其他 SDK 调用方实现 Artifact Center。协议事实以 `packages/protocol`、OpenAPI 和发布 SDK 为准；本文解释产品语义、安全边界和验收方法。

## 1. 设计结论

Artifact 不是任意 Project 文件的别名，也不是客户端从路径或扩展名推测出的“输出”。一个公共 Artifact 必须同时具备：

1. 一条允许的 `workspaceFileOperation(operation=artifact)` 证据；
2. 关联的 Project、Run、ToolCall 和 RunWorkspaceView；
3. 创建时记录的不可变内容哈希；
4. 读取时重新执行的 Project 生命周期、caller/actor 收窄和 artifactDir 路径边界检查。

当前实现复用上述既有事实，不增加第二套 Artifact 数据库。Artifact 内容仍位于 RunWorkspaceView 的受治理 `artifactDir`，公共接口只暴露 Project 级索引和按 Artifact ID 读取的有界内容块。未来迁移到对象存储时，公共合同不需要变化。

## 2. Capability negotiation

客户端必须先读取 `GET /waggle/v1/client/bootstrap`，并只在精确为 `true` 时启用对应功能：

| capability | 当前值 | 语义 |
| --- | --- | --- |
| `artifactCenter` | `true` | 支持增强 Artifact 列表、分页、生命周期和 provenance。 |
| `artifactContent` | `true` | 支持按 Artifact ID 读取有界内容块。 |
| `artifactDownload` | `true` | 支持 `purpose=download` 的分块下载。 |
| `artifactRichPreview` | `false` | 不支持 HTML/SVG/PDF/Notebook 等富预览。 |
| `artifactExport` | `false` | 不支持独立导出任务或导出包。 |

字段均为可选布尔值。旧服务端缺失字段时必须视为 unsupported，不能从路由 404、文件扩展名或历史缓存反推能力。

## 3. Artifact 列表

```http
GET /waggle/v1/projects/{projectId}/artifacts?actorRef={actorRef}&limit=100&cursor={opaque}
```

- `actorRef` 是可选收窄提示，不是认证凭据；部署认证插件或可信上游仍是 caller authority。
- `limit` 默认 100，最大 500。
- `cursor` 是与 Project 和 actor 收窄作用域绑定的不透明游标。
- 排序固定为 `createdAt` 降序，再按 `artifactId` 降序；翻页期间新增 Artifact 不会导致已有 continuation 重复。
- 响应包含 `truncated`，有后续页时包含 `nextCursor`。

每个 `ProjectArtifactView` 包含：

- `artifactId/projectId/runId/toolCallId/path/createdAt`：稳定定位与创建事实；普通用户界面不应直接显示内部 ID。
- `displayName/kind/mediaType/sizeBytes/revision/status`：服务端权威展示元数据。未知 kind 为 `unknown`，未知 media type 省略；客户端不得从扩展名自行补值。
- `preview`：`safe_text | download_only | unavailable`，并显式声明 active content、scripts、external resources 均为 `blocked`。
- `download`：当前可用性与单块最大字节数。
- `provenance.runSummary`：普通用户可直接展示的 Run 状态与时间摘要；`agentPackage` 提供包来源摘要，`evidenceRef` 与可选 `diffRef` 提供稳定审计定位。
- 顶层 `projectId/runId/toolCallId/path/packageRef` 和 provenance 中的 opaque refs 是兼容与导航字段，只进入 Developer Mode，不作为普通用户文案；前端不得显示、解析或从中推导文件 URL。
- `contentHash`：创建时不可变内容哈希。

当前 Artifact 为不可变 revision，初始 `revision=1`。同名输出是新的 Artifact，而不是静默覆盖旧 revision。后续若增加版本组，必须继续保持稳定排序和显式 revision，不改变现有 Artifact ID 的含义。

## 4. Preview 与 download

```http
GET /waggle/v1/projects/{projectId}/artifacts/{artifactId}/content
  ?actorRef={actorRef}
  &purpose=preview|download
  &offset=0
  &maxBytes=65536
```

`actorRef` 必填。响应为 JSON，内容使用 Base64，避免让浏览器/Electron 根据上游 MIME 自动执行响应体：

```json
{
  "projectId": "prj_...",
  "artifactId": "artifact_...",
  "displayName": "Summary report",
  "kind": "document",
  "mediaType": "text/markdown",
  "revision": 1,
  "purpose": "preview",
  "encoding": "base64",
  "content": "IyBTdW1tYXJ5...",
  "contentHash": "sha256:...",
  "range": {
    "offset": 0,
    "endOffset": 65535,
    "length": 65536,
    "totalBytes": 120000,
    "truncated": true,
    "nextOffset": 65536
  },
  "contentDisposition": {
    "type": "inline",
    "filename": "Summary report"
  },
  "security": {
    "rendering": "text_only",
    "activeContent": "blocked",
    "scripts": "blocked",
    "externalResources": "blocked"
  }
}
```

### 4.1 Preview

- 仅 `text/plain`、`text/markdown`、`text/x-diff`、`text/csv`、`application/json` 可使用 `purpose=preview`。
- preview 单块最大 256 KiB，默认 64 KiB。
- 前端只能按纯文本展示解码结果；即使 media type 是 JSON 或 Markdown，也不能注入 HTML、执行脚本、加载外链或继承页面权限。
- HTML、SVG、PDF、Notebook、图片、归档、二进制和未知格式返回 `415 artifact_preview_unsupported`。

### 4.2 Download

- `purpose=download` 适用于所有可用 Artifact，单块最大 4 MiB，默认 1 MiB。
- 前端按 `range.nextOffset` 顺序读取，直到 `truncated=false`；必须校验每页的 `artifactId/revision/contentHash/offset` 连续一致。
- `contentDisposition.type=attachment`。前端创建下载文件时使用返回的安全 `filename`，不能把 `path` 当作 URL，也不能直接导航到 RunWorkspaceView 路径。
- 下载能力不等于 export。`artifactExport=false` 时不应显示“导出 Project/Run/Artifact 包”等服务端能力。

## 5. 生命周期与错误

| HTTP | error | 前端行为 |
| --- | --- | --- |
| 400 | `invalid_artifact_request` | 修正 limit、purpose、offset 或 maxBytes。 |
| 400 | `artifact_cursor_invalid` | 丢弃旧分页序列，从第一页重建；不要把游标当授权。 |
| 403 | `denied` | fail closed，不显示旧缓存内容；重新建立合法 caller/actor 上下文。 |
| 404 | `project_not_found` / `artifact_not_found` | 移除失效定位，不尝试按 path 猜测替代资源。 |
| 409 | `artifact_content_changed` | 内容已不再匹配创建哈希；拒绝预览/下载并提示重新生成。 |
| 410 | `artifact_gone` | Project 已归档或 Artifact 内容已消失；清理缓存并停止重试。 |
| 413 | `artifact_content_too_large` | 降低 `maxBytes`，不能绕过服务端上限。 |
| 415 | `artifact_preview_unsupported` | 只提供明确的下载操作，不尝试 iframe/WebView/HTML 注入。 |
| 416 | `artifact_range_not_satisfiable` | 停止当前下载，重新读取列表元数据后再决定是否重试。 |
| 503 | `unavailable` | 保留入口并提供有界重试/诊断；不折叠为空列表。 |

Project 归档后，列表和内容均返回 `410 artifact_gone`。旧 `artifactId`、cursor、provenance 引用或客户端缓存都不能恢复访问权限。

## 6. Desktop 推荐流程

1. Bootstrap 检查 `artifactCenter === true`。
2. 用 `client.projects.artifactPages(projectId, { actorRef, limit })` 完整读取需要的页面；不要扫描 Session/Run 来拼列表。
3. 列表只使用服务端提供的 displayName/kind/mediaType/status/preview/download/provenance。
4. 选择 Artifact 后再次根据 `status` 与 capability 决定 preview 或 download。
5. Preview 调用 `artifactContent(..., { purpose: "preview" })` 并只按纯文本渲染。
6. Download 调用 `artifactContent(..., { purpose: "download" })`，严格按 range 拼接并核对 hash。
7. 任何 403/404/409/410 都 fail closed；瞬态 503 才保留有界重试。

## 7. 联合验收

1. 两个以上 Artifact 以 `limit=1` 分页，无遗漏、重复或 cursor scope 串线。
2. 普通文本 preview 返回 Base64、range 和 `text_only` 安全声明。
3. HTML/SVG/PDF/Notebook preview 返回 415；download 返回 attachment，Renderer 不执行内容或加载外链。
4. actor 不匹配返回 403；Artifact 不属于 Project 返回 404。
5. 修改 Artifact 文件后返回 409，响应不泄漏修改后的正文。
6. 删除 Artifact 文件或归档 Project 后返回 410。
7. 请求超过 byte bound 返回 413；非法 offset 返回 416。
8. OpenAPI、JSON Schema、SDK route/type、protocol SHA 和发布 tarball drift 门禁全部通过。

## 8. 当前明确不做

- MIME rich preview、iframe/WebView、PDF/Notebook renderer。
- Artifact 删除、恢复、跨 Project 分享和公共 URL。
- Project/Run 批量 export。
- 对象存储、预签名 URL、CDN 或跨设备缓存。
- 从普通 Project file path 自动升级为 Artifact。

这些能力必须各自新增 capability、安全模型和合同测试，不能由客户端在当前接口之上推断。
