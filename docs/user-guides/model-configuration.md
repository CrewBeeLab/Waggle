# LLM Model Configuration

This guide covers only LLM provider/model configuration. It does not cover external product capability providers. Product capability providers continue to use ProviderBundle / ProviderInstallation / ProviderAvailability / RunProviderSurface. LLM providers use the separate ModelProvider / ModelProfile / ModelCredential / RunModelSurface path.

For the frontend/backend requirements, API acceptance criteria, and iteration boundary behind this guide, see [Model Catalog and Connection Requirements](../development/model-catalog-connections-requirements.md).

## Catalog and reusable connections

The Control Plane exposes the model registry bundled with its installed runtime and reusable model connections:

```text
GET  /waggle/v1/model-catalog
GET  /waggle/v1/model-connections
POST /waggle/v1/model-connections
GET  /waggle/v1/model-connections/:connectionId
PATCH /waggle/v1/model-connections/:connectionId
```

Catalog metadata contains no credentials. A persistent connection stores an `env_ref`, external `secret_ref`, or an explicitly supported credentialless mode; it never stores an inline API key in ordinary configuration.

```json
{
  "id": "mconn_team_zai",
  "displayName": "Team Z.ai",
  "providerId": "zai",
  "providerKind": "openai-chat-completions",
  "scope": { "type": "project", "projectId": "prj_example" },
  "models": { "glm-5.2": { "name": "GLM-5.2" } },
  "defaultModelId": "glm-5.2",
  "credential": { "type": "env_ref", "envKey": "ZAI_API_KEY" },
  "source": "catalog"
}
```

Runs should normally reference the saved connection:

```json
{
  "modelRequest": {
    "connectionId": "mconn_team_zai",
    "modelId": "glm-5.2"
  }
}
```

Do not combine `connectionId` with `providerId`, `providerKind`, `baseUrl`, or `credential`; the Control Plane rejects ambiguous mixed requests.

The development package idempotently seeds `mconn_desktop_glm52_0721` for the regional Coding Plan endpoint and `mconn_desktop_glm52_standard_0721` for the regional Standard endpoint. Coding Plan remains the built-in default; Standard is explicit-only, and Waggle never falls back between them. The Catalog may retain the upstream global metadata URL, which is not the Windows/Docker deployment default.

Use `node scripts/model-endpoint-smoke.mjs <base-url>` to distinguish bounded HTTP/auth reachability from DNS, TLS, connection, or timeout failures without reading response bodies or printing credentials.

## Frontend and SDK integration

The delivered model APIs are available from `@crewbeelab/waggle-sdk` `0.8.14`; typed runtime failures and timeline failure fields require `0.8.15` or newer:

```ts
const [catalog, response] = await Promise.all([
  client.models.catalog(),
  client.models.connections()
]);

const connection = await client.models.saveConnection({
  displayName: "Project Z.ai",
  providerId: "zai",
  providerKind: "openai-chat-completions",
  scope: { type: "project", projectId: "prj_example" },
  models: { "glm-5.2": {} },
  defaultModelId: "glm-5.2",
  credential: { type: "env_ref", envKey: "ZAI_API_KEY" },
  source: "catalog",
  catalogVersion: catalog.version
});

await client.projects.createRun("prj_example", {
  actorRef: "user:yong",
  input: { task: "Review the project" },
  modelRequest: { connectionId: connection.id, modelId: "glm-5.2" }
});

await client.models.setConnectionStatus(connection.id, "disabled");
```

Posting an explicit existing `id` through `saveConnection` replaces the Connection configuration while retaining its original creation time. The status method only enables or disables. There is no delete API in this iteration.

Frontend model selectors should show Catalog models for discovery but treat them as unavailable until a usable Connection exists. One provider may have multiple Connections, so clients must key server rows by `connectionId`, not collapse them by `providerId`. The Control Plane default emits no `modelRequest`; a server Connection emits only `connectionId`, `modelId`, and optional settings.

Waggle Desktop currently implements Catalog/Connection loading and selection plus the existing device-local provider dialog. The next server-management UI can use the SDK calls above, but must offer only environment references, external secret references, or supported credentialless modes. The current server API does not accept a raw key for a persistent Connection. See the [frontend integration specification](../development/model-catalog-connections-requirements.md#5-frontend-integration-specification) for merge rules, states, errors, refresh behavior, and test cases.

## Desktop config file

Waggle Desktop and CLI Direct Mode can read a project `waggle.json` file with OpenCode-like model configuration:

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

Supported config locations, later files override earlier files:

```text
~/.config/waggle/config.json
<project>/waggle.json
<project>/.waggle/config.json
<project>/.waggle/local.json
```

Project-shared config may declare provider/model/baseURL/env references. It must not contain raw API keys. `waggle init` creates a starter `waggle.json`.

CLI helpers:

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

`waggle connect --env` stores an env credential reference in `~/.config/waggle/config.json`. `waggle connect --api-key` stores the raw key only in the local auth fallback `~/.local/share/waggle/auth.json` and writes `{waggle_auth:<provider>}` into config. It does not write raw keys into project or user config files. During `waggle run`, the CLI sends the local auth key as `modelRequest.inline_api_key` with `persist=false`, and the Control Plane converts it into a run-scoped secretRef.

`~/.local/share/waggle/auth.json` is an internal credential store owned by Waggle CLI / Desktop, not a user-edited config file. Users, Waggle Desktop, and external products should configure credentials through CLI, Desktop UI, or run-scoped `modelRequest` API; do not edit this file directly. To avoid shell history leaks, prefer `--env`, `--api-key-file`, or `--api-key-stdin`; use `--api-key` only in safe server-to-server contexts.

## Default model configuration

The Control Plane reads the default model from environment variables at startup.

```bash
WAGGLE_MODEL_PROVIDER_ID=zai
WAGGLE_MODEL_ID=glm-5.2
WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
WAGGLE_MODEL_THINKING_LEVEL=medium
ZAI_API_KEY=<real-provider-key>
```

Default values are defined in `apps/control-plane/src/config.ts`:

```text
providerId: zai
model: glm-5.2
baseUrl: https://open.bigmodel.cn/api/coding/paas/v4
credentialRef: env/ZAI_API_KEY
thinkingLevel: medium
```

`WAGGLE_MODEL_CONNECTION_SEED_FILE` selects the Connection JSON loaded idempotently at startup. Development Compose defaults to `config/model-connections.development.json`, and reseeding preserves an existing disabled status.

## Runtime failure fields

Run detail, `run.failed` events, Trace/Evidence, and the SDK timeline expose the same stable fields: `code`, `category`, `message/reason`, `retryable`, and optional `upstreamStatus` and `providerCode`. Categories are `connection`, `authentication`, `rate_limit`, `quota`, `timeout`, `output_limit`, `invalid_response`, and `adapter`.

Clients must use `category` and the server-owned `retryable` value instead of parsing message text. Public surfaces never include raw provider bodies, headers, tokens, or credential-bearing URLs.

## Configuration fields

| Environment variable | Required | Purpose |
| --- | --- | --- |
| `WAGGLE_MODEL_PROVIDER_ID` | No | Logical LLM provider id. Defaults to `zai`. |
| `WAGGLE_MODEL_ID` | No | Model id sent through the model gateway. Defaults to `glm-5.2`. |
| `WAGGLE_MODEL_BASE_URL` | No | Provider endpoint base URL. |
| `WAGGLE_MODEL_CREDENTIAL_ENV` | No | Name of the env var containing the real provider key. Defaults to `ZAI_API_KEY`. |
| `WAGGLE_MODEL_THINKING_LEVEL` | No | One of `off`, `minimal`, `low`, `medium`, `high`, `xhigh`. |

## Where values are stored

| Value | Stored in Waggle DB? | Storage location |
| --- | --- | --- |
| Default provider/model/base URL | No | Control Plane runtime environment. |
| Per-run model surface | Yes, sanitized | `RunModelSurface` and `AgentRunRecord.runModelSurfaceId`. |
| Per-run model selection | Yes, sanitized | `AgentRunRecord.model` / run metadata. |
| Credential reference | Yes | `RunModelSurface.credentialRef`, e.g. `env://ZAI_API_KEY` or `secret://waggle/runs/<runId>/model/<provider>`. |
| Credential fingerprint | Yes | Short hash prefix for evidence/debugging. |
| Raw provider API key | No for Waggle DB | Environment variable, local auth fallback, injected secret store, or in-memory run-scoped ephemeral secret. |

## Per-run model override: legacy `model`

Run creation may override the model by passing a `model` object:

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

The run parser rejects raw credential fields such as `apiKey`, `accessToken`, `authorization`, and `bearerToken`. Use `credentialRef` only.

## Product Mode BYOK: `modelRequest`

External products such as Honeydo can pass a run-scoped model key through `modelRequest`. This is intended for server-to-server Product Mode calls, not for project config files.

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

Ingress handling is fail-closed:

```text
inline apiKey -> run-scoped ephemeral secret -> secret://waggle/runs/<runId>/model/<provider>
RunModelSurface -> stores provider/model/settings/secretRef/fingerprint only
Trace/evidence/callback/logs -> no raw key
Runtime -> uses ModelGateway only
```

`persist` must be `false`. The raw key is not stored in the ordinary Waggle database.

## Per-run reasoning and output budgets

`modelRequest.settings` is persisted in `RunModelSurface` and passed to the PI runtime. Settings merge as `AgentPackage model.settings < modelRequest.settings`. `reasoningEffort` overrides the legacy deployment thinking level, `maxOutputTokens` is clamped to the Registry model limit, and finite `temperature` values are forwarded. The built-in `waggle.default-assistant` defaults to medium reasoning and 4096 output tokens.

If the provider stops with `stopReason=length`, the Run fails with `code=model_output_limit_reached`, `category=output_limit`, and `retryable=false`; truncated output is never reported as success. Narrow the task or explicitly raise the output budget after checking model limits and cost.

For local acceptance, a new default-assistant Session with Low reasoning uses 300 seconds as the latency target and 600 seconds as the normal-task observation budget. The server separately enforces the 120-second no-progress watchdog and the Project hard deadline, which defaults to 900 seconds.

## Credential reference support

The public model contract supports credential reference kinds:

```text
env
secret_store
product_integration
```

The default executable resolver supports env-backed credentials. The Control Plane also injects a run-scoped ephemeral secret resolver for `modelRequest.inline_api_key`. Other `secret_store` and `product_integration` refs require an injected resolver; without one, model credential resolution fails closed.

## Linux example

```bash
export WAGGLE_MODEL_PROVIDER_ID=zai
export WAGGLE_MODEL_ID=glm-5.2
export WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
export WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
export WAGGLE_MODEL_THINKING_LEVEL=medium
export ZAI_API_KEY='<real-provider-key>'
```

## Windows PowerShell example

```powershell
$env:WAGGLE_MODEL_PROVIDER_ID = "zai"
$env:WAGGLE_MODEL_ID = "glm-5.2"
$env:WAGGLE_MODEL_BASE_URL = "https://open.bigmodel.cn/api/coding/paas/v4"
$env:WAGGLE_MODEL_CREDENTIAL_ENV = "ZAI_API_KEY"
$env:WAGGLE_MODEL_THINKING_LEVEL = "medium"
$env:ZAI_API_KEY = "<real-provider-key>"
```

## Security rules

- Do not commit provider keys to the repository.
- Do not put raw provider keys in Run requests.
- The exception is Product Mode `modelRequest.credential.type=inline_api_key`, which must be server-to-server and `persist=false`; Waggle immediately converts it to a run-scoped secretRef.
- Do not expose raw provider keys to runners or prompts.
- Store production keys in the deployment secret store and expose only the required env var to the Control Plane process.
- LLM ModelProvider is not Product Provider. Do not model LLM keys through ProviderBundle or RunProviderSurface.
