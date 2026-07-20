# Model Catalog and Connection Requirements

## 1. Purpose

Waggle must let Desktop, CLI, SDK clients, and product backends select an LLM without coupling UI state, provider credentials, runtime protocol details, and run evidence into one object.

The minimum product flow is:

```text
choose a model -> connect credentials or endpoint -> select the connection -> create a run
```

This document is the implementation requirement for frontend/backend integration, acceptance testing, and later model-provider iteration. Public protocol types remain authoritative in `packages/protocol/src/model.ts`.

## 2. Baseline and principles

The design follows the current agent-harness baseline:

- OpenCode separates `/connect` credentials from provider/model configuration and obtains standard provider metadata from AI SDK and Models.dev: <https://opencode.ai/docs/providers>.
- Codex separates model selection, model-provider configuration, base URL, environment-backed headers, and auth commands: <https://github.com/openai/codex/blob/main/codex-rs/core/config.schema.json>.
- Claude Code documents LLM gateways as the central point for authentication, routing, cost controls, and audit logging: <https://docs.anthropic.com/en/docs/claude-code/llm-gateway>.

Waggle therefore applies these rules:

1. Catalog metadata is not a credential or user account.
2. A Model Connection represents one executable endpoint and credential binding.
3. A Run normally references a Connection; complete provider parameters remain an ephemeral compatibility path.
4. Raw provider keys never enter normal configuration, run metadata, traces, events, evidence, or repository records.
5. Runtime adapter selection is explicit. OpenAI Responses, Chat Completions, Anthropic Messages, Google, Bedrock, and Ollama are not assumed to be interchangeable.
6. Every accepted model selection is resolved by the Control Plane and recorded as a sanitized RunModelSurface.

## 3. Domain model

### 3.1 Model Catalog

`ModelCatalog` is read-only metadata generated from the model registry bundled with the installed runtime package.

Required fields:

| Field | Requirement |
| --- | --- |
| `version` | Deterministic hash of normalized provider/model metadata. |
| `generatedAt` | Time this Control Plane materialized the catalog. |
| `source` | Registry identity and installed registry version. |
| `providers` | Provider descriptors and their known models. |

Each model may describe display name, runtime adapter kind, reasoning/vision support, context window, and output-token limit. Missing capability data means unknown, not unsupported.

Catalog updates are delivered through runtime/package dependency updates and CI review. A running server must not silently download and activate unreviewed provider metadata.

### 3.2 Model Connection

`ModelConnection` is a reusable executable configuration:

- stable connection ID and display name;
- logical provider ID;
- runtime adapter kind;
- user, project, or system scope;
- optional base URL;
- allowed model definitions and optional default model;
- credential reference (`env_ref`, external `secret_ref`, or `none`);
- active/disabled status;
- catalog/custom source and optional catalog version;
- creation/update timestamps.

A catalog provider may have multiple Connections, for example two accounts, regions, gateways, or billing scopes. A Connection may expose multiple models.

### 3.3 Credential ownership

| Mode | Key owner | Run behavior |
| --- | --- | --- |
| Desktop local key | Electron main-process credential store | Desktop sends `inline_api_key`, `persist:false`; Control Plane creates a run-scoped secret. |
| Environment reference | Control Plane deployment | Connection stores only `envKey`; runtime resolves the environment value. |
| Secret-manager reference | Server secret integration | Connection stores only `secretRef`; an injected resolver returns the secret. |
| Credentialless local/ambient auth | Ollama, Bedrock, Vertex where supported | Connection stores `none`; runtime uses local or ambient identity. |

Browser localStorage, project configuration, ordinary database records, logs, and evidence must never contain raw keys.

### 3.4 Run selection

Preferred request:

```json
{
  "modelRequest": {
    "connectionId": "mconn_team_gateway",
    "modelId": "coding-model"
  }
}
```

Compatibility/BYOK request:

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

`connectionId` cannot be combined with provider ID, adapter kind, base URL, or credential fields. This removes ambiguous precedence and prevents a caller from replacing part of a governed Connection.

## 4. Backend requirements

### 4.1 API surface

| Method | Route | Behavior |
| --- | --- | --- |
| `GET` | `/waggle/v1/model-catalog` | Return the installed, versioned Catalog. |
| `GET` | `/waggle/v1/model-connections` | List Connections visible to the caller. |
| `POST` | `/waggle/v1/model-connections` | Create or replace a Connection using credential references. |
| `GET` | `/waggle/v1/model-connections/:connectionId` | Return one Connection. |
| `PATCH` | `/waggle/v1/model-connections/:connectionId` | Enable or disable one Connection. |

Connection responses must never contain raw secrets.

### 4.2 Connection validation

The Control Plane must reject:

- unknown catalog providers when `source=catalog`;
- catalog model IDs absent from the selected catalog provider;
- missing or unknown default model IDs;
- custom OpenAI-compatible/Ollama Connections without a base URL;
- unsupported adapter kinds;
- malformed environment-variable names;
- raw inline keys in persistent Connection requests;
- credentialless providers without an explicitly supported local/ambient-auth path;
- URLs with embedded credentials, sensitive query parameters, unsupported schemes, metadata hosts, or non-local plain HTTP.

DNS resolution, redirect revalidation, private-network policy, and deployment-specific egress allowlists remain a required server-hardening follow-up before arbitrary untrusted tenants can register URLs.

### 4.3 Resolution and evidence

For a Connection-backed Run, the resolver must:

1. load the Connection and require `status=active`;
2. enforce user/project scope;
3. choose explicit `modelId` or the Connection default;
4. require that the model belongs to the Connection;
5. apply AgentPackage provider/model allow rules;
6. convert the Connection credential to a runtime credential reference;
7. persist `connectionId`, provider, adapter kind, model, catalog version, base URL hash, credential source/fingerprint, policy hash, and explanation in RunModelSurface;
8. pass no raw key to runners, prompts, events, metadata, or evidence.

No automatic model fallback is part of the minimum implementation. A later fallback feature must be explicit in ModelProfile and visible in RunModelSurface explanations.

## 5. Frontend requirements

### 5.1 Unified selector

Desktop has one model selector that merges:

1. Control Plane default;
2. active server Connections;
3. device-local Connections;
4. Catalog entries that are visible but unavailable until connected.

The selector must distinguish unavailable Catalog models from usable Connections and must not send a Catalog provider as though it were a credentialed Connection.

### 5.2 Connect provider flow

The minimum Desktop dialog continues to create device-local Connections:

- provider ID and display name;
- adapter/provider type;
- base URL;
- model ID and display name;
- environment reference or local key;
- optional default selection.

Saving a local key must occur in Electron main, never renderer state or localStorage. A later server-storage option should call the same Connection API and offer only credential-reference or approved secret-manager workflows.

### 5.3 Run request behavior

- Server Connection selection sends `connectionId` and `modelId` only.
- Device Connection selection sends provider ID, adapter kind, model ID, base URL, and an environment reference or run-ephemeral key.
- Control Plane default sends no model override.
- The UI blocks submission when the selected model is unavailable, disabled, or missing its device credential.

## 6. SDK requirements

The TypeScript SDK exposes:

```ts
client.models.catalog()
client.models.connections()
client.models.connection(connectionId)
client.models.saveConnection(request)
client.models.setConnectionStatus(connectionId, status)
```

SDK contracts include Catalog, Connection, credential-reference, adapter-kind, and `RunModelRequest.connectionId` types. The SDK remains HTTP-only and does not resolve provider credentials itself.

## 7. Acceptance tests

### 7.1 Protocol and API

- Catalog response has a deterministic `sha256:` version and installed registry source.
- Catalog contains at least the models supported by the packaged runtime smoke configuration.
- Catalog-backed Connection registration rejects unknown provider/model combinations.
- Connection list/get survives the configured SQLite/PostgreSQL repository adapter.
- Connection responses contain no `apiKey`, bearer token, or raw authorization value.
- Disable prevents new Runs from using the Connection.

### 7.2 Run resolution

- A Run can resolve an active Connection and its default model.
- An explicit model works only when present in the Connection.
- User/project scope mismatch fails closed.
- Connection plus inline provider fields fails closed.
- AgentPackage model allow rules still apply.
- RunModelSurface and evidence include Connection/catalog references and contain no raw key.
- Existing direct provider requests and `inline_api_key persist:false` remain compatible.

### 7.3 Runtime adapters

- Known registry providers resolve their native PI model definitions rather than the former ZAI-only lookup.
- Custom OpenAI Responses, Chat Completions, and Anthropic Messages choose the requested adapter.
- Ollama can run without an API key.
- Unknown custom providers without a base URL fail with an actionable error.

### 7.4 Desktop and SDK

- SDK resource-route drift test covers all Model APIs.
- Desktop loads Catalog and Connections only after a live Control Plane connection.
- Server Connection selection sends only `connectionId` and `modelId`.
- Device-local selection sends `providerKind` and never puts a key in renderer persistence.
- Missing/disabled Catalog entries cannot be selected for a Run.
- Existing Control Plane default and local Z.ai flows continue to work.

## 8. Delivery status and iteration boundary

### Minimum implementation in this iteration

- runtime-derived, versioned Catalog;
- persistent Connection metadata and credential references;
- Catalog/Connection HTTP and SDK APIs;
- Connection-backed Run resolution and evidence fields;
- explicit runtime adapter kind and all-provider PI registry lookup;
- credentialless Ollama/ambient-provider handling;
- Desktop merge of server Catalog, server Connections, and device Connections;
- compatibility with current run-ephemeral BYOK.

### Follow-up, not part of the minimum implementation

- OAuth/device-code provider authentication;
- server-managed encrypted key ingestion and rotation UI;
- live `/models` discovery and capability probes;
- DNS/redirect-aware egress enforcement and organization allowlists;
- ModelProfile CRUD/default precedence and governed fallback routing;
- usage, budget, rate-limit, and cost-aware routing;
- automatic Catalog update PR workflow and deprecation overlays;
- multi-tenant authorization middleware beyond current repository scope checks.

These follow-ups must extend Catalog, Connection, Profile, and RunModelSurface rather than creating parallel provider configuration concepts.
