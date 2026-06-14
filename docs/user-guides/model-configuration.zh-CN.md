# LLM 模型配置

本指南只覆盖 LLM provider / model 配置，不覆盖外部产品能力 provider。产品能力 provider 继续使用 ProviderBundle / ProviderInstallation / ProviderAvailability / RunProviderSurface。LLM provider 使用独立的 ModelProvider / ModelProfile / ModelCredential / RunModelSurface 路径。

## Desktop 配置文件

Waggle Desktop 和 CLI Direct Mode 可以读取项目中的 `waggle.json` 文件，使用类似 OpenCode 的模型配置：

```json
{
  "$schema": "https://waggle.dev/config.json",
  "model": "zai/glm-5.1",
  "small_model": "zai/glm-5.1",
  "provider": {
    "zai": {
      "name": "Z.ai",
      "kind": "openai-compatible",
      "options": {
        "baseURL": "https://open.bigmodel.cn/api/coding/paas/v4",
        "apiKey": "{env:ZAI_API_KEY}"
      },
      "models": {
        "glm-5.1": { "name": "GLM 5.1" }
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
waggle models use zai/glm-5.1
waggle models use-small zai/glm-5.1
waggle models doctor
```

`waggle connect --env` 会在 `~/.config/waggle/config.json` 中保存 env 凭据引用。`waggle connect --api-key` 只会把原始 key 保存到本地 auth fallback `~/.local/share/waggle/auth.json`，并在配置中写入 `{waggle_auth:<provider>}`；它不会把原始 key 写入项目或用户配置文件。执行 `waggle run` 时，CLI 会以 `modelRequest.inline_api_key` 且 `persist=false` 发送本地 auth key，Control Plane 会将其转换为 run-scoped secretRef。

`~/.local/share/waggle/auth.json` 是 Waggle CLI / Desktop 的内部凭据存储文件，不是用户手工编辑入口。用户、Waggle Desktop 或外部产品应通过 CLI、Desktop UI 或 run-scoped `modelRequest` API 配置凭据；不要直接写入该文件。为了避免 shell history 泄露，优先使用 `--env`、`--api-key-file` 或 `--api-key-stdin`，仅在安全的 server-to-server 场景使用 `--api-key`。

## 默认模型配置

Control Plane 在启动时从环境变量读取默认模型。

```bash
WAGGLE_MODEL_PROVIDER_ID=zai
WAGGLE_MODEL_ID=glm-5.1
WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
WAGGLE_MODEL_THINKING_LEVEL=medium
ZAI_API_KEY=<real-provider-key>
```

默认值定义在 `apps/control-plane/src/config.ts`：

```text
providerId: zai
model: glm-5.1
baseUrl: https://open.bigmodel.cn/api/coding/paas/v4
credentialRef: env/ZAI_API_KEY
thinkingLevel: medium
```

## 配置字段

| 环境变量 | 是否必需 | 用途 |
| --- | --- | --- |
| `WAGGLE_MODEL_PROVIDER_ID` | 否 | 逻辑 LLM provider id。默认 `zai`。 |
| `WAGGLE_MODEL_ID` | 否 | 通过 model gateway 发送的 model id。默认 `glm-5.1`。 |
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
    "model": "glm-5.1",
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
    "modelId": "glm-5.1",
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
export WAGGLE_MODEL_ID=glm-5.1
export WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
export WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
export WAGGLE_MODEL_THINKING_LEVEL=medium
export ZAI_API_KEY='<real-provider-key>'
```

## Windows PowerShell 示例

```powershell
$env:WAGGLE_MODEL_PROVIDER_ID = "zai"
$env:WAGGLE_MODEL_ID = "glm-5.1"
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
