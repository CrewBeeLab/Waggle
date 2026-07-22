# Model Catalog 与 Model Connection 需求及前端接入方案

## 1. 目标

Waggle 必须允许 Desktop、CLI、SDK 调用方和产品后端选择 LLM，同时避免把 UI 状态、Provider 凭据、运行时协议细节和 Run 证据耦合到同一个对象中。

最小产品流程为：

```text
选择模型 -> 配置凭据或端点 -> 选择 Connection -> 创建 Run
```

本文是前后端联调、验收测试和后续模型 Provider 迭代的实现需求。公开协议类型以 `packages/protocol/src/model.ts` 为准。

本文由 Waggle 仓库维护，是 Desktop、CLI、SDK 调用方及其他接入产品理解 Waggle 能力的唯一规范入口。接入方仓库不应复制或派生本文；若实现需要调整，应以 Waggle 的公开契约为依据，由对应项目自行维护其内部实现说明。

本文对应实现的交付状态：

| 范围 | 已交付能力 |
| --- | --- |
| Waggle Control Plane | Catalog 与 Connection HTTP API、Connection 持久化仓储、基于 Connection 的 Run 解析、脱敏后的 RunModelSurface 证据。 |
| `@crewbeelab/waggle-sdk` | 类型化 `client.models.*` API、公开模型失败契约和 timeline 投影，本轮版本为 `0.8.15`。 |
| Waggle Desktop | 读取并合并服务端 Catalog/Connection 与设备 Provider，展示不可直接执行的 Catalog 条目，选择服务端 Connection，并发送 `connectionId`。 |
| Desktop 服务端 Connection 管理 UI | 本轮未交付。创建、更新、启停 API 已通过 SDK/HTTP 提供，供下一轮前端迭代使用。 |

当前经审查的 Runtime Registry 基线为 `@earendil-works/pi-ai@0.80.10`。Catalog 保留上游定义的 Z.ai `glm-5.2` 和全局元数据端点 `https://api.z.ai/api/coding/paas/v4`；Windows/Docker development 部署的内置默认运行端点覆盖为区域 Coding Plan 地址 `https://open.bigmodel.cn/api/coding/paas/v4`。二者属于不同 Authority，不能用部署覆盖反写 Catalog。默认凭据引用为 `{ kind: "env", ref: "ZAI_API_KEY" }`，原始 key 不进入普通配置或持久化记录。

本文对“当前已实现”和“下一轮前端迭代”的区分是规范性边界。前端不能因为 Catalog 中存在某个条目，就推断服务端已经支持密钥托管、OAuth、实时模型发现或自动 fallback。

## 2. 技术基线与设计原则

本方案对齐当前 Agent Harness 技术基线：

- OpenCode 将 `/connect` 凭据与 Provider/Model 配置分离，并从 AI SDK 和 Models.dev 获取标准 Provider 元数据：<https://opencode.ai/docs/providers>。
- Codex 将模型选择、Model Provider 配置、Base URL、环境变量 Header 和认证命令分离：<https://github.com/openai/codex/blob/main/codex-rs/core/config.schema.json>。
- Claude Code 将 LLM Gateway 定义为认证、路由、成本控制和审计的集中入口：<https://docs.anthropic.com/en/docs/claude-code/llm-gateway>。

Waggle 因此遵循以下规则：

1. Catalog 元数据不是凭据，也不是用户账号。
2. Model Connection 表示一个可执行端点及其凭据绑定。
3. Run 通常引用 Connection；完整 Provider 参数只保留为一次性兼容路径。
4. Provider 原始密钥不得进入普通配置、Run 元数据、Trace、Event、Evidence 或 Repository Record。
5. 运行时 Adapter 必须显式选择，不能假设 OpenAI Responses、Chat Completions、Anthropic Messages、Google、Bedrock 和 Ollama 互相兼容。
6. 每次被接受的模型选择都必须由 Control Plane 解析，并以脱敏 RunModelSurface 记录。

## 3. 领域模型

### 3.1 Model Catalog

`ModelCatalog` 是从已安装 Runtime Package 内置模型注册表生成的只读元数据。

必需字段：

| 字段 | 要求 |
| --- | --- |
| `version` | 规范化 Provider/Model 元数据的确定性哈希。 |
| `generatedAt` | 当前 Control Plane 生成 Catalog 的时间。 |
| `source` | 注册表标识和已安装版本。 |
| `providers` | Provider 描述及其已知模型。 |

每个模型可以包含显示名称、运行时 Adapter 类型、Reasoning/Vision 支持、Context Window 和最大输出 Token。能力字段缺失表示“未知”，不表示“不支持”。

Catalog 更新随 Runtime/Package 依赖更新进入，并经过 CI 审查。运行中的服务不得静默下载并启用未经审查的 Provider 元数据。

### 3.2 Model Connection

`ModelConnection` 是可复用的可执行配置，包含：

- 稳定的 Connection ID 和显示名称；
- 逻辑 Provider ID；
- 运行时 Adapter 类型；
- User、Project 或 System Scope；
- 可选 Base URL；
- 允许使用的模型定义和可选默认模型；
- 凭据引用：`env_ref`、外部 `secret_ref` 或 `none`；
- Active/Disabled 状态；
- Catalog/Custom 来源及可选 Catalog Version；
- 创建和更新时间。

同一个 Catalog Provider 可以拥有多个 Connection，例如不同账号、Region、Gateway 或计费范围。一个 Connection 也可以暴露多个模型。

### 3.3 凭据归属

| 模式 | 密钥所有者 | Run 行为 |
| --- | --- | --- |
| Desktop 本机密钥 | Electron Main Process Credential Store | Desktop 发送 `inline_api_key` 和 `persist:false`；Control Plane 创建 Run Scope Secret。 |
| 环境变量引用 | Control Plane 部署环境 | Connection 只保存 `envKey`，Runtime 解析环境变量值。 |
| Secret Manager 引用 | 服务端 Secret Integration | Connection 只保存 `secretRef`，由注入的 Resolver 返回 Secret。 |
| 无凭据或 Ambient Auth | Ollama、Bedrock、Vertex 等明确支持的实现 | Connection 保存 `none`，Runtime 使用本机或环境身份。 |

Browser localStorage、Project 配置、普通数据库记录、日志和 Evidence 都不得包含原始密钥。

### 3.4 Run 模型选择

推荐请求：

```json
{
  "modelRequest": {
    "connectionId": "mconn_team_gateway",
    "modelId": "coding-model"
  }
}
```

兼容/BYOK 请求：

```json
{
  "modelRequest": {
    "providerId": "custom-provider",
    "providerKind": "openai-chat-completions",
    "modelId": "coding-model",
    "baseUrl": "https://llm.example.com/v1",
    "credential": {
      "type": "inline_api_key",
      "apiKey": "<run-only-secret>",
      "persist": false
    }
  }
}
```

`connectionId` 不能与 Provider ID、Adapter 类型、Base URL 或 Credential 字段组合使用。这样可以消除优先级歧义，并防止调用方替换受治理 Connection 的部分配置。

## 4. 后端需求

### 4.1 API

| Method | Route | 成功状态 | 行为 |
| --- | --- | --- | --- |
| `GET` | `/waggle/v1/model-catalog` | `200` | 返回已安装且带版本的 Catalog。 |
| `GET` | `/waggle/v1/model-connections` | `200` | 返回 Repository 可见的 Connection。当前接口尚未针对不可信多租户调用方做授权过滤。 |
| `POST` | `/waggle/v1/model-connections` | 新建 `201`，替换 `200` | 使用凭据引用创建或替换 Connection。 |
| `GET` | `/waggle/v1/model-connections/:connectionId` | `200` | 返回一个 Connection；ID 不存在时返回 `404`。 |
| `PATCH` | `/waggle/v1/model-connections/:connectionId` | `200` | 启用或停用 Connection。 |

Connection Response 不得包含原始 Secret。

### 4.2 Connection 校验

Control Plane 必须拒绝：

- `source=catalog` 时不存在的 Catalog Provider；
- 不属于所选 Catalog Provider 的 Model ID；
- 缺失或不存在的默认 Model ID；
- 缺少 Base URL 的 Custom OpenAI-Compatible/Ollama Connection；
- 不支持的 Adapter 类型；
- 格式错误的环境变量名；
- Persistent Connection Request 中的原始 Inline Key；
- 未明确支持本机/Ambient Auth 的无凭据 Provider；
- 包含内嵌凭据、敏感 Query、非支持协议、Metadata Host 或非本机明文 HTTP 的 URL。

在允许不可信租户注册任意 URL 之前，服务端仍需补充 DNS 解析、Redirect 重校验、Private Network Policy 和部署级 Egress Allowlist。

### 4.3 解析与 Evidence

对于基于 Connection 的 Run，Resolver 必须：

1. 加载 Connection 并要求 `status=active`；
2. 强制执行 User/Project Scope；
3. 选择显式 `modelId` 或 Connection 默认模型；
4. 确认模型属于 Connection；
5. 应用 AgentPackage Provider/Model Allow Rule；
6. 将 Connection Credential 转换为 Runtime Credential Reference；
7. 在 RunModelSurface 中保存 `connectionId`、Provider、Adapter、Model、Catalog Version、Base URL Hash、Credential Source/Fingerprint、Policy Hash 和解析说明；
8. 不向 Runner、Prompt、Event、Metadata 或 Evidence 传递原始密钥。

本轮不包含自动模型 Fallback。后续 Fallback 必须在 ModelProfile 中显式定义，并在 RunModelSurface Explanation 中可见。

### 4.4 Development 默认 Connection

Development package 通过 `WAGGLE_MODEL_CONNECTION_SEED_FILE` 加载并幂等 upsert 两个稳定 Connection：

| Connection ID | 显示名 | Base URL | 默认行为 |
| --- | --- | --- | --- |
| `mconn_desktop_glm52_0721` | `GLM-5.2 Coding Plan` | `https://open.bigmodel.cn/api/coding/paas/v4` | 内置默认；省略 `modelRequest` 时使用。 |
| `mconn_desktop_glm52_standard_0721` | `GLM-5.2 Standard API` | `https://open.bigmodel.cn/api/paas/v4` | 仅显式选择后使用。 |

两者均使用 `providerId=zai`、`providerKind=openai-chat-completions`、`model/defaultModel=glm-5.2` 和 `env_ref:ZAI_API_KEY`，但保持独立 Connection ID、端点及授权语义。Standard 余额不足、429 或其他失败不得自动切换到 Coding Plan；重启时保留既有 Connection 的 Disabled 状态。

端点连通性检查使用：

```bash
node scripts/model-endpoint-smoke.mjs https://open.bigmodel.cn/api/coding/paas/v4
node scripts/model-endpoint-smoke.mjs https://open.bigmodel.cn/api/paas/v4
```

Smoke 只输出 Origin、可达性、HTTP 状态和稳定分类，不读取或打印响应正文、请求 Header 或凭据。`401/403` 表示端点可达但需要认证；DNS、TLS、连接和超时错误分别归入连接失败。

### 4.5 模型运行失败契约

模型调用失败后，Run detail、`run.failed` Product Event、Trace/Evidence 和 SDK timeline 必须表达同一组公开字段：

| 字段 | 含义 |
| --- | --- |
| `code` | 稳定代码：`model_provider_connection_failed`、`model_provider_authentication_failed`、`model_provider_rate_limited`、`model_provider_quota_exhausted`、`model_provider_timeout`、`model_output_limit_reached`、`model_provider_invalid_response` 或 `model_adapter_failed`。 |
| `category` | `connection`、`authentication`、`rate_limit`、`quota`、`timeout`、`output_limit`、`invalid_response` 或 `adapter`。 |
| `message` / `reason` | Waggle 生成的规范化安全文本；不得回传 Provider 原始正文。 |
| `retryable` | 服务端权威重试判断；认证、Quota、无效响应和 Adapter 错误默认为 `false`。 |
| `upstreamStatus` | 可选且只允许 `100..599` 的 Provider HTTP 状态。 |
| `providerCode` | 可选、受字符集和长度限制的 Provider 业务代码，例如 `1113`。 |

原始响应正文、Header、Token、带凭据 URL 和不受限异常文本不得进入公开 Run surface。调用方应使用 `category` 和 `retryable` 选择恢复操作，不能解析 `message` 文案。

`RunModelSurface.settings` 不是只读审计元数据。Runtime 必须按 `AgentPackage model.settings < modelRequest.settings` 合并，并把 `temperature`、`maxOutputTokens` 和 `reasoningEffort` 传入 PI；Run 的 reasoning 设置覆盖部署级旧版 thinking level，输出上限不得超过 Registry 模型上限。Provider 以 `stopReason=length` 结束时必须产生 `model_output_limit_reached/output_limit/retryable=false`，不得把截断回答投影为 succeeded。内置默认助手使用 medium reasoning 和 4096 输出 token；调用方可只覆盖 reasoning 并继承该输出预算。

环境凭据引用不存在、为空或只含空白时，Model Gateway 必须在发送请求前 fail closed，并归一为 `category=authentication`、`code=model_provider_authentication_failed`、`retryable=false`；不能误报为 adapter failure，也不能把环境变量名当作已配置凭据。Coding Plan 与 Standard 继续保持独立 Connection：验证某个凭据时应分别记录端点 preset 与稳定状态，任何一端失败都不能触发静默 fallback。

## 5. 前端接入规范

本节是 Waggle Desktop 及其他 Browser/Electron Client 的前端交付契约，既描述当前参考客户端行为，也描述下一轮可基于现有 API 实现的管理 UI。

### 5.1 面向用户的产品概念

UI 应只向普通用户呈现三个概念：

| 概念 | 含义 | 是否可执行 |
| --- | --- | --- |
| Model | 一个命名的 LLM 能力，例如 `glm-5.2`；仅有元数据不代表已有访问权。 | 只有通过可用 Connection 或 Control Plane Default 才能执行。 |
| Provider | 用于发现和分组的厂商或协议来源。 | 否。Catalog Provider 不是已认证账号。 |
| Connection | 可复用的端点、凭据绑定和模型 Allowlist。 | Active 且 Scope 匹配时可执行。 |

普通选择流程不应展示 `providerKind`、`env_ref`、`RunModelSurface` 等运行时术语。这些信息只属于高级设置、诊断或 Developer Mode。

### 5.2 前端标识与 View Model

Provider ID 不能作为唯一 UI Row ID，因为一个 Provider 可以拥有多个服务端或设备 Connection。参考 Desktop 使用以下稳定 ID：

```text
control-plane-default
connection:<connectionId>
catalog:<providerId>
<deviceProviderId>
```

当前 `ComposerModelSelection.providerId` 保存的是 UI Row ID，不一定是逻辑 Provider ID。创建 Run 前，前端必须解析该 Row，并从 View Model 生成逻辑 `providerId` 或 `connectionId`。

最小 View Model：

```ts
interface ModelProviderViewModel {
  id: string;                  // 稳定 UI Row ID
  providerId?: string;         // 逻辑 Provider ID
  connectionId?: string;       // 仅服务端 Connection 使用
  name: string;
  runtimeKind?: ModelProviderKind;
  source: 'control-plane-default' | 'server-catalog' | 'server-connection' | 'device';
  catalogVersion?: string;
  status: 'connected' | 'missing_key' | 'invalid_key' | 'local' | 'disabled' | 'error';
  baseURL?: string;
  models: ModelViewModel[];
}
```

原始凭据不能成为 View Model 字段。设备 Row 可以保存不透明的本机 Credential Reference 或环境变量名，但保存操作完成后不得继续保存 Key Value。

### 5.3 初始化加载与合并算法

Control Plane Connection 和 Desktop 本机配置初始化后：

1. 从 Electron 管理的 Waggle Config/Auth Bridge 加载 Device Provider。
2. 如果 Control Plane 为 Live 且已连接，并行请求 Catalog 和 Connections。
3. 创建一个 Control Plane Default Row。
4. 保留 Device Row。
5. 每个 Server Connection 单独生成一行。Active 可选，Disabled 可见但不可用。
6. 每个 Catalog Provider 生成 Discovery Row；其模型全部 Disabled，因为只有 Catalog 元数据不能执行。
7. 如果相同 Provider 已有 Active Connection，仍保留 Catalog Row，但引导用户使用已配置 Connection。
8. 重新校验当前选择。如果 Row 或 Model 消失，保留 Composer 文本，但阻止提交并提供模型恢复入口。

当前参考客户端的合并顺序：

```text
Control Plane Default -> Device Provider -> Server Connection -> Catalog Discovery Row
```

不得按 `providerId` 去重 Connection。同一 Provider 的两个 Connection 可能代表不同账号、Gateway、Region、Scope 或 Budget。

### 5.4 Loading、Empty 与兼容状态

| 情况 | 前端行为 |
| --- | --- |
| Catalog/Connection Loading | 保持 Selector 尺寸稳定，显示非阻塞 Loading。 |
| 新服务端同时支持两个 API | 合并四类来源并允许选择服务端 Connection。 |
| Model API 返回 `404` | 视为旧版兼容服务端：保留 Control Plane Default 和 Device Provider，隐藏服务端发现/管理入口。 |
| 网络请求失败 | 保留内存和设备选择，将服务端数据标记为 Stale，并提供 Retry；不得删除本机 Provider 配置。 |
| Catalog 为空 | 不显示 Discovery Row，已有 Server/Device Connection 仍可用。 |
| Connection 列表为空 | Catalog Row 保持可见但 Disabled，并显示 Connect Action。 |
| 已选 Connection 被停用或删除 | 阻止下一次提交并要求重新选择，不得静默 Fallback。 |

当前 Desktop 在 Catalog/Connection 加载失败时会保留旧模型流程。下一轮前端应提供 Retry/Stale UI，而不是只写 Debug Log。

### 5.5 Model Selector 行为

统一 Selector 应按来源分组，并在已知时展示模型能力。它必须保证：

- Control Plane Default 固定表示为 `control-plane-default/server-default`，并且不发送 Model Override。
- Server Connection 只有在 Active 时可选。
- Device Model 只有在本机 Credential State 可用时可选，明确支持无凭据的 Provider 除外。
- Catalog Model 仅用于发现，必须 Disabled 并提供 Connect Action。
- 能力字段未知时不得推断模型不支持 Tool、Reasoning 或 Vision。
- Search 同时匹配 Provider Display Name、Model Display Name 和 Model ID。
- 选中项显示为 `<Connection 或 Provider 名称> / <Model Display Name>`；Developer Mode 可以附加 ID。

### 5.6 Run Request 映射

前端必须根据所选 Row 的 `source` 生成请求，不能根据显示文本猜测：

| 选择来源 | 发送给 Waggle 的 `modelRequest` |
| --- | --- |
| Control Plane Default | 省略 `modelRequest`。 |
| Server Connection | `{ connectionId, modelId, settings? }` |
| 使用 Env Ref 的 Device Provider | `{ providerId, providerKind, modelId, baseUrl?, credential: { type: "env_ref", envKey }, settings? }` |
| 使用本机 Key 的 Device Provider | Provider 字段加 `credential: { type: "inline_api_key", apiKey, persist: false }`；Key 必须在发送前即时从 Electron Main 获取。 |
| Catalog Discovery Row | 不得提交，应打开 Connect Flow。 |

Server Connection 示例：

```ts
await client.projects.createRun(projectId, {
  actorRef,
  input: { task },
  modelRequest: {
    connectionId: selected.connectionId,
    modelId: selectedModel.modelId,
    settings: { reasoningEffort }
  }
});
```

存在 `connectionId` 时，不得发送 `providerId`、`providerKind`、`baseUrl` 或 `credential`。后端会用 HTTP `409` 和 `run_model_policy_denied` 拒绝混合 Authority。

### 5.7 Connect 与管理流程

#### Device Local Flow：当前已实现

当前 Desktop Dialog 可以创建包含 Provider ID、Display Name、Adapter Kind、Base URL、Model ID/Name 以及 Env Ref 或 Local Key 的 Device Provider。Renderer 通过 Preload Bridge 发送保存请求，Electron Main 负责配置和凭据写入，Renderer 在完成后清空 Key Input。

Device 配置作为 Per-Run Compatibility/BYOK 路径使用，不会创建服务端 Model Connection。

#### Server Connection Flow：下一轮前端，后端 API 已交付

前端可以增加 `Save on this server` 模式：

1. 用户选择 Catalog Provider 或 Custom Provider。
2. 用户选择一个或多个 Model ID 以及默认模型。
3. 用户选择 System、Project 或 User Scope。
4. 用户选择 Env Ref、External Secret Ref 或允许的 Credentialless 模式。
5. 前端调用 `client.models.saveConnection(request)`。
6. 成功后重新加载 Connections，选中 `connection:<returned id>`，Catalog Row 继续保持 Discovery-Only。

服务端 API 不接受 Persistent Connection 的原始 Key。前端不得提供 `Store API key on server`，直到独立的加密 Key Ingestion/Rotation 契约完成。本机 Key 仍只能 Device-Local 且 Run-Ephemeral。

编辑 Connection 时使用相同 `id` 调用 `saveConnection`；当前 API 为 Upsert 并保留 `createdAt`。启停使用 `setConnectionStatus`。本轮不提供 Delete。

### 5.8 Catalog 与 Custom Connection Form

当 `source: "catalog"` 时：

- Provider 和 Model 必须来自返回的 Catalog；
- 发送当前 `catalog.version` 用于追踪；
- 服务端使用当前 Catalog 的 Model Definition 和规范化 Provider Kind；
- Client 提供的 Model Definition 只表达所请求的 Model ID Set，不是权威元数据；
- 有 Catalog Default Base URL 时可默认使用，也可以为已批准 Gateway 显式覆盖。

当 `source: "custom"` 时：

- 必须填写 Provider ID、Display Name、显式 Adapter Kind、至少一个 Model ID 和 Credential Mode；
- OpenAI-Compatible 和 Ollama 必须提供 `baseURL`；
- 明文 HTTP 只能用于本机 Endpoint；
- URL Userinfo 或 Query Parameter 中不得包含凭据。

### 5.9 Refresh 与失效

以下情况必须重新加载 Catalog 和 Connections：

- Control Plane URL/Token 重连成功；
- Connection 创建或更新成功；
- Connection 状态改变；
- 用户点击 Retry/Refresh；
- Run 因 Connection 缺失或 Disabled 失败。

Catalog `version` 是 Cache Key，`generatedAt` 仅供展示，不能使内容相同的 Catalog 失效。最小实现不需要持续 Polling，只在上述生命周期事件刷新。

### 5.10 错误映射

Connection 管理 API 返回紧凑的 `{ error, ...details }`。前端应将已知错误映射为恢复操作，并在诊断中保留服务端 Message/Details：

| HTTP/Error | 用户恢复操作 |
| --- | --- |
| `400 invalid_model_connection_request` | 保留 Form 值并标记缺失或无效字段。 |
| `400 model_catalog_provider_not_found` | 刷新 Catalog 并要求重新选择 Provider。 |
| `400 model_connection_requires_models` | 要求至少选择一个模型。 |
| `400 model_connection_default_model_not_found` | 将默认模型重置为已选模型。 |
| `400 model_connection_requires_base_url` | Focus Base URL 字段。 |
| `400 unsafe_model_base_url` | 说明只接受 HTTPS 或本机 HTTP Endpoint。 |
| `400 model_connection_requires_credential_ref` | 要求 Env/Secret Ref。 |
| `404 model_connection_not_found` | 刷新 Connections 并清理 Stale Selection。 |
| `409 run_model_policy_denied` | 检查 `details.reason`，修复 Selection 或 Scope，不得原样重试。 |

常见 `details.reason` 包括 `model_connection_not_found`、`model_connection_disabled`、`model_connection_scope_denied`、`model_not_available_on_connection` 和 `model_connection_cannot_be_combined_with_inline_provider_fields`。

这些确定性的校验或 Policy Failure 不能归类为临时网络错误。未知 `5xx`、连接中断和 Timeout 可以走普通 Retry。

运行中的 Provider 失败使用第 4.5 节的结构化字段：认证失败引导更新凭据；Quota 引导检查账号；Rate Limit 或可重试连接/超时允许延迟重试；无效响应和 Adapter 失败应提示查看服务端诊断。前端不得显示或记录任何未列入公开字段的 Provider Error Body。

### 5.11 前端安全要求

- Renderer State、localStorage、Log、Telemetry、Crash Report、URL Parameter 和 Query Cache 不得包含原始 Provider Key。
- Device Key 只能在构建 Run Request 时从 Electron Main 读取，并在请求结束后清理引用。
- 不得把 `secretRef` 当作 Credential Value 展示，最多显示其 Source Type 和非敏感 Label。
- 前端过滤不能代替 Scope Enforcement，后端在 Run Resolution 时执行权威校验。
- 当前 List API 返回 Repository 可见 Connection，尚未提供多租户授权过滤。在完成后端授权前，不得向不可信多租户 Client 暴露该服务。
- Diagnostics 捕获到 `inline_api_key` 时必须对 Request Body 脱敏。

### 5.12 前端交付切片

下一轮 Desktop 推荐按以下顺序实施：

1. 为 Catalog/Connection 增加显式 Loading、Stale、Retry 状态。
2. 在重连和 Mutation 后刷新服务端模型状态。
3. 增加从 Catalog 创建 Connection 的 Env/Secret/Credentialless Form。
4. 增加 Server Connection 编辑与 Enable/Disable。
5. 增加确定性 Error Code 映射和 Stale Selection 恢复。
6. 按第 7 节增加 Component、Store、Request Mapping 和 Live Control Plane Test。

Server-Side Encrypted Key Storage、OAuth、Provider Health Probe、Delete、Fallback Routing 和 Cost Control 是独立的后续切片，不是本轮前端交付的隐藏需求。

## 6. SDK 需求

TypeScript SDK 提供：

```ts
client.models.catalog()
client.models.connections()
client.models.connection(connectionId)
client.models.saveConnection(request)
client.models.setConnectionStatus(connectionId, status)
```

SDK Contract 包含 Catalog、Connection、Credential Reference、Adapter Kind、`RunModelRequest.connectionId`、`AgentRunFailure` 和 `RunFailedPayload` 类型。SDK 只负责 HTTP，不自行解析 Provider Credential。`ErrorSegment` 保留 `code`、`category`、`retryable`、`upstreamStatus` 和 `providerCode`；面对旧服务端事件时这些字段可缺省，并继续使用 `message/reason` 回退。

## 7. 验收测试

### 7.1 Protocol 与 API

- Catalog Response 拥有确定性的 `sha256:` Version 和已安装 Registry Source。
- Catalog 至少包含 Packaged Runtime Smoke 配置支持的模型。
- Catalog Connection Registration 拒绝不存在的 Provider/Model 组合。
- Connection List/Get 在配置的 SQLite/PostgreSQL Repository Adapter 中持久化。
- Connection Response 不包含 `apiKey`、Bearer Token 或原始 Authorization Value。
- Disabled Connection 不能用于新 Run。
- Development seed 在重启后保持两个固定 Connection ID，且保留已有 Disabled 状态。

### 7.2 Run Resolution

- Run 可以解析 Active Connection 及其默认模型。
- 显式 Model 只有属于 Connection 时才能使用。
- User/Project Scope 不匹配时 Fail Closed。
- Connection 与 Inline Provider Field 混用时 Fail Closed。
- AgentPackage Model Allow Rule 继续生效。
- RunModelSurface 和 Evidence 包含 Connection/Catalog Reference，且不包含原始 Key。
- 现有 Direct Provider Request 和 `inline_api_key persist:false` 保持兼容。
- Standard 与 Coding Plan Connection 解析到各自端点，失败时不得相互 Fallback。
- AgentPackage 与 Run settings 按确定优先级合并，持久化后的 reasoning、temperature 和输出预算实际传入 RuntimeAdapter。

### 7.3 Runtime Adapter

- 已知 Registry Provider 使用原生 PI Model Definition，而不是旧的 ZAI-Only Lookup。
- Custom OpenAI Responses、Chat Completions 和 Anthropic Messages 使用请求指定的 Adapter。
- Ollama 可以在没有 API Key 时运行。
- 未提供 Base URL 的未知 Custom Provider 返回可操作错误。
- Provider 连接、认证、429、Quota、超时、无效响应和 Adapter 异常映射为稳定且脱敏的失败分类。
- Run detail、Events、Trace/Evidence 和 SDK timeline 的公开失败字段一致。
- PI `stopReason=length` 归一为 `model_output_limit_reached/output_limit`，截断文本不能成为 succeeded 结果。
- 默认助手新 Session、Low reasoning 的普通短任务以 300 秒内完成为延迟目标、600 秒为普通任务验收观察上限；120 秒无进展和 Project 默认 900 秒硬期限仍由服务端独立执行。超过 300 秒应报告 latency regression，但事件持续推进时不能重建 Run。

### 7.4 Desktop 与 SDK

- SDK Resource Route Drift Test 覆盖全部 Model API。
- Desktop 只在连接 Live Control Plane 后加载 Catalog 和 Connections。
- Catalog 和 Connections 并行加载，不阻塞 Device Provider。
- 不支持 Model API 的旧服务端继续支持 Control Plane Default 与 Device Provider。
- 同一 Provider 的两个 Active Connection 保持为独立可选 Row。
- Server Connection Selection 只发送 `connectionId` 和 `modelId`。
- Device Selection 发送 `providerKind`，且 Renderer Persistence 不保存 Key。
- Missing/Disabled Catalog Entry 不能用于 Run。
- Selected Connection 消失或 Disabled 时阻止提交，但不丢失 Composer 文本。
- Catalog Refresh 保留有效 Selection，只使 Stale Selection 失效。
- 已知 API Error 映射到第 5.10 节的恢复操作。
- Connection Create/Update/Status 成功后触发 Reload。
- Renderer Diagnostics 和 Request Capture 对 `inline_api_key` 脱敏。
- 现有 Control Plane Default 与 Local Z.ai Flow 继续工作。

最小自动化测试层：

| 层级 | 必需用例 |
| --- | --- |
| Pure Mapper/Store Test | Merge Order、Stable ID、Duplicate Provider Connection、Disabled Catalog Row、Stale Selection。 |
| Request Builder Test | Default Omission、Server `connectionId`、Env Ref、Local Ephemeral Key、No Mixed Authority。 |
| Component Test | Loading、Empty、Disabled、Search、Retry、Connect Action、Enable/Disable。 |
| SDK/Mock HTTP Test | Catalog/List/Create/Get/Status Route 及已知 Error Body。 |
| Packaged Live Smoke | 连接由当前源码重建的 Docker Waggle，加载 Catalog，注册 Env Ref Connection，创建真实 Run，并检查 RunModelSurface/Evidence。 |

## 8. 本轮交付与迭代边界

### 本轮最小实现

- Runtime 派生且带版本的 Catalog；
- Persistent Connection Metadata 与 Credential Reference；
- Catalog/Connection HTTP 和 SDK API；
- Connection-Backed Run Resolution 与 Evidence Field；
- 显式 Runtime Adapter Kind 和全 Provider PI Registry Lookup；
- Credentialless Ollama/Ambient Provider；
- Desktop 合并 Server Catalog、Server Connection 和 Device Connection；
- 兼容当前 Run-Ephemeral BYOK。
- Development package 幂等种入 Standard/Coding Plan 两个区域 Connection；
- 稳定、脱敏且服务端拥有 `retryable` 判定的模型失败契约；
- 不读取正文或凭据的端点 reachability smoke。

### 后续迭代，不属于本轮最小实现

- OAuth/Device Code Provider Authentication；
- Server Managed Encrypted Key Ingestion 和 Rotation UI；
- Live `/models` Discovery 和 Capability Probe；
- DNS/Redirect-Aware Egress Enforcement 与 Organization Allowlist；
- ModelProfile CRUD、Default Precedence 和 Governed Fallback Routing；
- Usage、Budget、Rate Limit 与 Cost-Aware Routing；
- 自动 Catalog Update PR Workflow 和 Deprecation Overlay；
- 超出当前 Repository Scope Check 的 Multi-Tenant Authorization Middleware。

后续功能必须扩展 Catalog、Connection、Profile 和 RunModelSurface，不能建立平行的 Provider 配置概念。

## 9. 实现与归属映射

| 关注点 | Source of Truth |
| --- | --- |
| Public Type | `packages/protocol/src/model.ts` |
| Catalog Generation | `packages/runtime-pi/src/pi-model-catalog.ts` |
| Runtime Provider/Model Binding | `packages/runtime-pi/src/pi-model-gateway.ts` |
| Runtime Failure Classification | `packages/core/src/runtime/model-runtime-failure.ts` |
| HTTP Route 与 Persistent Request Validation | `apps/control-plane/src/http/model-http-routes.ts` |
| Development Connection Seed | `apps/control-plane/src/model-connection-seeding.ts`、`config/model-connections.development.json` |
| Per-Run Request Parsing 与 URL Safety | `apps/control-plane/src/request-parsers.ts` |
| Connection Scope/Model/Credential Resolution | `packages/core/src/models/run-model-resolver-service.ts` |
| API Integration Test | `test/controlPlaneApp.test.mjs` |
| Runtime Adapter Test | `test/piModelGateway.test.mjs` |
| SDK Public Contract 与 Method | `waggle-sdk/src/contracts/index.ts`、`waggle-sdk/src/client/index.ts` |
| Desktop Model View Model 与 Merge | `waggle-desktop/src/features/models/model-provider-catalog.ts`、`waggle-desktop/src/app/state/ui-store.ts` |
| Desktop Server Load Lifecycle | `waggle-desktop/src/shared/waggle/WaggleRuntimeProvider.tsx` |
| Desktop Run Request Mapping | `waggle-desktop/src/features/runs/composer-run-request.ts`、`waggle-desktop/src/shared/waggle/runtime-store.ts` |
| Desktop Model Configuration UI | `waggle-desktop/src/features/models/components/ModelProviderControls.tsx` |

Repository 归属保持分离：Waggle 负责协议执行和治理，SDK 负责类型化 HTTP Access，Desktop 负责 UI State 和 Device Credential Handling。Contract 变更必须同步所有受影响仓库，并在发布前通过跨仓 Drift Check。
