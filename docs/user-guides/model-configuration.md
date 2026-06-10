# LLM Model Configuration

This guide covers only LLM provider/model configuration. It does not cover external product capability providers.

## Default model configuration

The Control Plane reads the default model from environment variables at startup.

```bash
WAGGLE_MODEL_PROVIDER_ID=zai
WAGGLE_MODEL_ID=glm-5.1
WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
WAGGLE_MODEL_THINKING_LEVEL=medium
ZAI_API_KEY=<real-provider-key>
```

Default values are defined in `apps/control-plane/src/config.ts`:

```text
providerId: zai
model: glm-5.1
baseUrl: https://open.bigmodel.cn/api/coding/paas/v4
credentialRef: env/ZAI_API_KEY
thinkingLevel: medium
```

## Configuration fields

| Environment variable | Required | Purpose |
| --- | --- | --- |
| `WAGGLE_MODEL_PROVIDER_ID` | No | Logical LLM provider id. Defaults to `zai`. |
| `WAGGLE_MODEL_ID` | No | Model id sent through the model gateway. Defaults to `glm-5.1`. |
| `WAGGLE_MODEL_BASE_URL` | No | Provider endpoint base URL. |
| `WAGGLE_MODEL_CREDENTIAL_ENV` | No | Name of the env var containing the real provider key. Defaults to `ZAI_API_KEY`. |
| `WAGGLE_MODEL_THINKING_LEVEL` | No | One of `off`, `minimal`, `low`, `medium`, `high`, `xhigh`. |

## Where values are stored

| Value | Stored in Waggle DB? | Storage location |
| --- | --- | --- |
| Default provider/model/base URL | No | Control Plane runtime environment. |
| Per-run model selection | Yes, sanitized | `AgentRunRecord.model` / run metadata. |
| Credential reference | Yes | Model selection metadata, e.g. `{ kind: "env", ref: "ZAI_API_KEY" }`. |
| Raw provider API key | No | Environment variable or deployment secret store. |

## Per-run model override

Run creation may override the model by passing a `model` object:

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

The run parser rejects raw credential fields such as `apiKey`, `accessToken`, `authorization`, and `bearerToken`. Use `credentialRef` only.

## Credential reference support

The public model contract supports credential reference kinds:

```text
env
secret_store
product_integration
```

The default executable resolver supports env-backed credentials. `secret_store` and `product_integration` require an injected resolver; without one, model credential resolution fails closed.

## Linux example

```bash
export WAGGLE_MODEL_PROVIDER_ID=zai
export WAGGLE_MODEL_ID=glm-5.1
export WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
export WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
export WAGGLE_MODEL_THINKING_LEVEL=medium
export ZAI_API_KEY='<real-provider-key>'
```

## Windows PowerShell example

```powershell
$env:WAGGLE_MODEL_PROVIDER_ID = "zai"
$env:WAGGLE_MODEL_ID = "glm-5.1"
$env:WAGGLE_MODEL_BASE_URL = "https://open.bigmodel.cn/api/coding/paas/v4"
$env:WAGGLE_MODEL_CREDENTIAL_ENV = "ZAI_API_KEY"
$env:WAGGLE_MODEL_THINKING_LEVEL = "medium"
$env:ZAI_API_KEY = "<real-provider-key>"
```

## Security rules

- Do not commit provider keys to the repository.
- Do not put raw provider keys in Run requests.
- Do not expose raw provider keys to runners or prompts.
- Store production keys in the deployment secret store and expose only the required env var to the Control Plane process.
