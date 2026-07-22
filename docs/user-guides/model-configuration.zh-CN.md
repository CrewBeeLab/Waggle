# LLM 模型配置

本指南只覆盖 LLM provider / model 配置，不覆盖外部产品能力 provider。产品能力 provider 继续使用 ProviderBundle / ProviderInstallation / ProviderAvailability / RunProviderSurface。LLM provider 使用独立的 ModelProvider / ModelProfile / ModelCredential / RunModelSurface 路径。

前后端契约、验收标准和迭代边界见 [Model Catalog 与 Model Connection 需求及前端接入方案](../development/model-catalog-connections-requirements.md)。

## Catalog 与可复用 Connection

Control Plane 提供只读 Catalog 和可持久化的 Connection API：

```text
GET  /waggle/v1/model-catalog
GET  /waggle/v1/model-connections
POST /waggle/v1/model-connections
GET  /waggle/v1/model-connections/:connectionId
PATCH /waggle/v1/model-connections/:connectionId
```

Catalog 只表达 Runtime Registry 元数据，不代表账号已认证。Connection 绑定端点、模型 allowlist 与 `env_ref`、外部 `secret_ref` 或明确支持的无凭据模式；普通配置不保存原始 API key。Run 通常只发送：

```json
{
  "modelRequest": {
    "connectionId": "mconn_desktop_glm52_0721",
    "modelId": "glm-5.2"
  }
}
```

存在 `connectionId` 时不得同时发送 `providerId`、`providerKind`、`baseUrl` 或 `credential`。Development package 会幂等提供以下两个 Connection：

| Connection | Endpoint | 用途 |
| --- | --- | --- |
| `mconn_desktop_glm52_0721` | `https://open.bigmodel.cn/api/coding/paas/v4` | Coding Plan，默认。 |
| `mconn_desktop_glm52_standard_0721` | `https://open.bigmodel.cn/api/paas/v4` | Standard API，仅显式选择。 |

二者不会自动 Fallback。Catalog 仍可能显示上游全局元数据端点 `https://api.z.ai/api/coding/paas/v4`；这是 Registry 元数据，不是本机部署默认值。

检查端点是否可达但不暴露正文或凭据：

```bash
node scripts/model-endpoint-smoke.mjs https://open.bigmodel.cn/api/coding/paas/v4
node scripts/model-endpoint-smoke.mjs https://open.bigmodel.cn/api/paas/v4
```

`401/403` 表示端点可达且需要认证，不应误报为连接失败。

## Desktop 配置文件

Waggle Desktop 和 CLI Direct Mode 可以读取项目中的 `waggle.json` 文件，使用类似 OpenCode 的模型配置：

```json
{
  "$schema": "https://waggle.dev/config.json",
  "model": "zai/glm-5.2",
  "small_model": "zai/glm-5.2",
  "provider": {
    "zai": {
      "name": "Z.ai",
      "kind": "openai-compatible",
      "options": {
        "baseURL": "https://open.bigmodel.cn/api/coding/paas/v4",
        "apiKey": "{env:ZAI_API_KEY}"
      },
      "models": {
        "glm-5.2": { "name": "GLM-5.2" }
      }
    }
  }
}
```

支持的配置位置如下，后读取的文件会覆盖先读取的文件：

```text
~/.config/waggle/config.json
<project>/waggle.json
<project>/.waggle/config.json
<project>/.waggle/local.json
```

项目共享配置可以声明 provider / model / baseURL / env 引用，但不得包含原始 API key。`waggle init` 会创建初始 `waggle.json`。

CLI helper：

```bash
waggle connect zai --env ZAI_API_KEY --base-url https://open.bigmodel.cn/api/coding/paas/v4
waggle connect zai --api-key <provider-key> --base-url https://open.bigmodel.cn/api/coding/paas/v4
waggle connect zai --api-key-file .local/zai_token
cat .local/zai_token | waggle connect zai --api-key-stdin
waggle models list
waggle models use zai/glm-5.2
waggle models use-small zai/glm-5.2
waggle models doctor
```

`waggle connect --env` 会在 `~/.config/waggle/config.json` 中保存 env 凭据引用。`waggle connect --api-key` 只会把原始 key 保存到本地 auth fallback `~/.local/share/waggle/auth.json`，并在配置中写入 `{waggle_auth:<provider>}`；它不会把原始 key 写入项目或用户配置文件。执行 `waggle run` 时，CLI 会以 `modelRequest.inline_api_key` 且 `persist=false` 发送本地 auth key，Control Plane 会将其转换为 run-scoped secretRef。

`~/.local/share/waggle/auth.json` 是 Waggle CLI / Desktop 的内部凭据存储文件，不是用户手工编辑入口。用户、Waggle Desktop 或外部产品应通过 CLI、Desktop UI 或 run-scoped `modelRequest` API 配置凭据；不要直接写入该文件。为了避免 shell history 泄露，优先使用 `--env`、`--api-key-file` 或 `--api-key-stdin`，仅在安全的 server-to-server 场景使用 `--api-key`。

## 默认模型配置

Control Plane 在启动时从环境变量读取默认模型。

```bash
WAGGLE_MODEL_PROVIDER_ID=zai
WAGGLE_MODEL_ID=glm-5.2
WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
WAGGLE_MODEL_THINKING_LEVEL=medium
ZAI_API_KEY=<real-provider-key>
```

Development Compose 只转发主机环境或未跟踪本地 `.env` 中的 `ZAI_API_KEY`，没有配置时传入空值。仓库不提供非空占位 key，因为占位值会被上游当作无效凭据并返回 401，容易把“未配置”误判为“已配置但账户无权限”。启动前应通过安全的本机凭据来源注入真实 key；不要把真实 key 写入仓库、文档或受版本控制的 `.env`。

默认值定义在 `apps/control-plane/src/config.ts`：

```text
providerId: zai
model: glm-5.2
baseUrl: https://open.bigmodel.cn/api/coding/paas/v4
credentialRef: env/ZAI_API_KEY
thinkingLevel: medium
```

`WAGGLE_MODEL_CONNECTION_SEED_FILE` 可以指定启动时幂等加载的 Connection JSON。Development Compose 默认使用 `config/model-connections.development.json`；seed 只 upsert 稳定配置，重启时保留管理员已设置的 Disabled 状态。

## 运行失败字段

模型失败在 Run detail、`run.failed` Event、Trace/Evidence 和 `@crewbeelab/waggle-sdk` timeline 中使用相同字段：`code`、`category`、`message/reason`、`retryable`，以及可选的 `upstreamStatus`、`providerCode`。category 为 `connection`、`authentication`、`rate_limit`、`quota`、`timeout`、`output_limit`、`invalid_response` 或 `adapter`。

调用方应按 `category` 与服务端给出的 `retryable` 决定恢复动作，不要解析 message 文案。公开字段不会包含 Provider 原始响应正文、Header、Token 或带凭据 URL。

## 配置字段

| 环境变量 | 是否必需 | 用途 |
| --- | --- | --- |
| `WAGGLE_MODEL_PROVIDER_ID` | 否 | 逻辑 LLM provider id。默认 `zai`。 |
| `WAGGLE_MODEL_ID` | 否 | 通过 model gateway 发送的 model id。默认 `glm-5.2`。 |
| `WAGGLE_MODEL_BASE_URL` | 否 | Provider endpoint base URL。 |
| `WAGGLE_MODEL_CREDENTIAL_ENV` | 否 | 保存真实 provider key 的环境变量名。默认 `ZAI_API_KEY`。 |
| `WAGGLE_MODEL_THINKING_LEVEL` | 否 | 取值为 `off`、`minimal`、`low`、`medium`、`high`、`xhigh` 之一。 |

## 值的存储位置

| 值 | 是否存储在 Waggle DB | 存储位置 |
| --- | --- | --- |
| 默认 provider / model / base URL | 否 | Control Plane 运行时环境。 |
| 单次 run 的 model surface | 是，已脱敏 | `RunModelSurface` 与 `AgentRunRecord.runModelSurfaceId`。 |
| 单次 run 的模型选择 | 是，已脱敏 | `AgentRunRecord.model` / run metadata。 |
| 凭据引用 | 是 | `RunModelSurface.credentialRef`，例如 `env://ZAI_API_KEY` 或 `secret://waggle/runs/<runId>/model/<provider>`。 |
| 凭据指纹 | 是 | 用于 evidence / debugging 的短 hash 前缀。 |
| 原始 provider API key | 不存入 Waggle DB | 环境变量、本地 auth fallback、注入的 secret store，或内存中的 run-scoped ephemeral secret。 |

## 单次 run 模型覆盖：旧版 `model`

创建 Run 时可以传入 `model` 对象覆盖模型：

```json
{
  "model": {
    "providerId": "zai",
    "model": "glm-5.2",
    "baseUrl": "https://open.bigmodel.cn/api/coding/paas/v4",
    "credentialRef": {
      "kind": "env",
      "ref": "ZAI_API_KEY"
    },
    "thinkingLevel": "medium"
  }
}
```

Run parser 会拒绝 `apiKey`、`accessToken`、`authorization`、`bearerToken` 等原始凭据字段。请只使用 `credentialRef`。

## Product Mode BYOK：`modelRequest`

Honeydo 等外部产品可以通过 `modelRequest` 传入 run-scoped model key。这用于服务端到服务端的 Product Mode 调用，不用于项目配置文件。

```json
{
  "projectId": "prj_honeydo_yong",
  "agentPackageId": "honeydo.todo-manager",
  "actorRef": "user:yong",
  "input": { "message": "整理今天会议记录为待办" },
  "modelRequest": {
    "providerId": "zai",
    "modelId": "glm-5.2",
    "settings": {
      "reasoningEffort": "medium",
      "maxOutputTokens": 8192
    },
    "credential": {
      "type": "inline_api_key",
      "apiKey": "<provider-key>",
      "persist": false,
      "ttlSeconds": 7200
    },
    "reason": "Product BYOK for this run"
  }
}
```

Ingress 处理默认 fail-closed：

```text
inline apiKey -> run-scoped ephemeral secret -> secret://waggle/runs/<runId>/model/<provider>
RunModelSurface -> stores provider/model/settings/secretRef/fingerprint only
Trace/evidence/callback/logs -> no raw key
Runtime -> uses ModelGateway only
```

`persist` 必须为 `false`。原始 key 不存入普通 Waggle 数据库。

## 单次 Run 的推理与输出预算

`modelRequest.settings` 会进入持久化的 `RunModelSurface`，并在执行时传入 PI runtime。设置按以下优先级合并，后者覆盖前者：

```text
AgentPackage model.settings < modelRequest.settings
```

- `reasoningEffort` 控制本次 PI 调用的推理强度，并覆盖部署环境中的旧版 `WAGGLE_MODEL_THINKING_LEVEL`。`none` 表示不向 Provider 发送 reasoning 参数。
- `maxOutputTokens` 映射为 PI 的输出 token 上限，并且不会超过 Registry 中该模型声明的最大值。
- `temperature` 在是有限数字时传入 PI；`verbosity` 保留在公开契约和 RunModelSurface 中，当前 PI adapter 不对它做额外转换。
- 内置 `waggle.default-assistant` 默认使用 `reasoningEffort=medium` 和 `maxOutputTokens=4096`。例如 Desktop 只发送 `reasoningEffort=low` 时，会使用 Low 推理并继承 4096 的输出上限。

如果 Provider 因输出上限返回 `stopReason=length`，Run 会以 `code=model_output_limit_reached`、`category=output_limit`、`retryable=false` 失败；Waggle 不会把被截断的回答标记为成功。调用方应缩小任务范围，或在确认模型能力和成本后显式提高 `maxOutputTokens`，不能盲目重试相同请求。

本地开发验收中，新的默认助手 Session、Low reasoning、普通短任务以 300 秒内完成为延迟目标，以 600 秒为普通任务验收观察上限。300 秒用于识别延迟回归，不是 Provider SLA；超过后应记录 warning，但只要事件 sequence 和时间戳仍持续推进，就不属于 120 秒无进展超时，并应继续观察同一个 Run 到 600 秒。服务端仍由 Project `maxRunDurationSeconds` 约束，默认硬上限为 900 秒。客户端不能因超过前端目标或观察上限而重复创建 Run。

## 凭据引用支持

公共模型契约支持以下 credential reference kind：

```text
env
secret_store
product_integration
```

默认可执行 resolver 支持 env-backed credential。Control Plane 也会为 `modelRequest.inline_api_key` 注入 run-scoped ephemeral secret resolver。其他 `secret_store` 与 `product_integration` 引用需要注入 resolver；若没有 resolver，模型凭据解析会 fail closed。

## Linux 示例

```bash
export WAGGLE_MODEL_PROVIDER_ID=zai
export WAGGLE_MODEL_ID=glm-5.2
export WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
export WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
export WAGGLE_MODEL_THINKING_LEVEL=medium
export ZAI_API_KEY='<real-provider-key>'
```

## Windows PowerShell 示例

```powershell
$env:WAGGLE_MODEL_PROVIDER_ID = "zai"
$env:WAGGLE_MODEL_ID = "glm-5.2"
$env:WAGGLE_MODEL_BASE_URL = "https://open.bigmodel.cn/api/coding/paas/v4"
$env:WAGGLE_MODEL_CREDENTIAL_ENV = "ZAI_API_KEY"
$env:WAGGLE_MODEL_THINKING_LEVEL = "medium"
$env:ZAI_API_KEY = "<real-provider-key>"
```

## 安全规则

- 不要把 provider key 提交到仓库。
- 不要在 Run 请求中放入原始 provider key。
- 唯一例外是 Product Mode `modelRequest.credential.type=inline_api_key`，它必须是 server-to-server 调用且 `persist=false`；Waggle 会立即将其转换为 run-scoped secretRef。
- 不要把原始 provider key 暴露给 runner 或 prompt。
- 生产 key 应存储在部署 secret store 中，并且只向 Control Plane 进程暴露必需的环境变量。
- LLM ModelProvider 不是 Product Provider。不要通过 ProviderBundle 或 RunProviderSurface 建模 LLM key。
