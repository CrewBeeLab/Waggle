# Model Catalog and Connection Requirements

## 1. Purpose

Waggle must let Desktop, CLI, SDK clients, and product backends select an LLM without coupling UI state, provider credentials, runtime protocol details, and run evidence into one object.

The minimum product flow is:

```text
choose a model -> connect credentials or endpoint -> select the connection -> create a run
```

This document is the implementation requirement for frontend/backend integration, acceptance testing, and later model-provider iteration. Public protocol types remain authoritative in `packages/protocol/src/model.ts`.

Delivery snapshot for the implementation documented here:

| Surface | Delivered behavior |
| --- | --- |
| Waggle Control Plane | Catalog and Connection HTTP APIs, persistent Connection repositories, Connection-backed Run resolution, sanitized RunModelSurface evidence. |
| `@crewbeelab/waggle-sdk` | Typed `client.models.*` APIs and public model contracts, released in `0.8.14`. |
| Waggle Desktop | Reads and merges server Catalog/Connections with device providers, renders unavailable Catalog entries, selects server Connections, and sends `connectionId`. |
| Desktop server-Connection management UI | Not delivered in this iteration. Create/update/status operations are available through SDK/HTTP for the next frontend iteration. |

When this document distinguishes **implemented now** from **next frontend iteration**, that boundary is normative. Frontend code must not infer server-side key storage, OAuth, live model discovery, or automatic fallback from the presence of a Catalog entry.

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

| Method | Route | Success | Behavior |
| --- | --- | --- | --- |
| `GET` | `/waggle/v1/model-catalog` | `200` | Return the installed, versioned Catalog. |
| `GET` | `/waggle/v1/model-connections` | `200` | List repository-visible Connections. The current route is not yet authorization-filtered for untrusted multi-tenant callers. |
| `POST` | `/waggle/v1/model-connections` | `201` create, `200` replace | Create or replace a Connection using credential references. |
| `GET` | `/waggle/v1/model-connections/:connectionId` | `200` | Return one Connection; missing IDs return `404`. |
| `PATCH` | `/waggle/v1/model-connections/:connectionId` | `200` | Enable or disable one Connection. |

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

## 5. Frontend integration specification

This section is the handoff contract for Waggle Desktop and other browser/Electron clients. It describes both the current reference-client behavior and the next management UI that can be built on the delivered APIs.

### 5.1 Product concepts shown to users

The UI should use three user-facing concepts:

| Concept | Meaning | Executable? |
| --- | --- | --- |
| Model | A named LLM capability such as `glm-5.1`; metadata alone does not imply access. | Only through a usable Connection or the Control Plane default. |
| Provider | A vendor or protocol source shown for discovery and grouping. | No. A Catalog provider is not an authenticated account. |
| Connection | A reusable endpoint plus credential binding and model allowlist. | Yes, when active and in scope. |

Avoid showing runtime terms such as `providerKind`, `env_ref`, or `RunModelSurface` in ordinary selection flows. They belong in advanced settings, diagnostics, or Developer Mode.

### 5.2 Frontend identity and view-model rules

Provider IDs are not unique UI row IDs because one provider can have multiple server and device Connections. The reference Desktop uses these stable identities:

```text
control-plane-default
connection:<connectionId>
catalog:<providerId>
<deviceProviderId>
```

`ComposerModelSelection.providerId` currently stores the UI row ID, not always the logical provider ID. Before creating a Run, the frontend resolves that row and emits the logical `providerId` or `connectionId` from the row's view model.

Minimum view-model fields:

```ts
interface ModelProviderViewModel {
  id: string;                  // stable UI row ID
  providerId?: string;         // logical provider ID
  connectionId?: string;       // only for server Connections
  name: string;
  runtimeKind?: ModelProviderKind;
  source: 'control-plane-default' | 'server-catalog' | 'server-connection' | 'device';
  catalogVersion?: string;
  status: 'connected' | 'missing_key' | 'invalid_key' | 'local' | 'disabled' | 'error';
  baseURL?: string;
  models: ModelViewModel[];
}
```

Raw credentials are not view-model fields. A device row may carry an opaque local credential reference or environment-variable name; it must never carry the key value after the save operation completes.

### 5.3 Initial load and merge algorithm

After the Control Plane connection and local Desktop configuration have initialized:

1. Load device providers from the Electron-owned Waggle config/auth bridge.
2. If the Control Plane is live and connected, request Catalog and Connections in parallel.
3. Build one Control Plane default row.
4. Preserve device rows.
5. Add every server Connection as a separate row. Active Connections are selectable; disabled Connections are visible but unavailable.
6. Add every Catalog provider as a discovery row. Every Catalog model is disabled because Catalog metadata alone is not executable.
7. If one or more active Connections use the same provider, retain the Catalog row but direct users to a configured Connection.
8. Revalidate the current selection. If its row or model disappeared, keep the task text but block submission and show a model-selection recovery action.

The merge order used by the current reference client is:

```text
Control Plane default -> device providers -> server Connections -> Catalog discovery rows
```

Do not deduplicate Connections by `providerId`. Two Connections for the same provider may represent different accounts, gateways, regions, scopes, or budgets.

### 5.4 Loading, empty, and compatibility states

| Situation | Required frontend behavior |
| --- | --- |
| Catalog and Connections loading | Keep the selector dimension stable; show a non-blocking loading state. |
| New server supports both APIs | Merge all four sources and enable server Connection selection. |
| Server returns `404` for model APIs | Treat it as an older compatible server: retain Control Plane default and device providers, and hide server discovery/management actions. |
| Network request fails | Retain the last in-memory/device choices, mark server-derived data stale, and offer retry. Do not delete local provider configuration. |
| Catalog is empty | Show no discovery rows; existing server/device Connections remain usable. |
| Connection list is empty | Catalog rows remain visible but disabled with a Connect action. |
| Selected Connection becomes disabled or disappears | Block the next submission and require another selection; do not silently fall back. |

The current Desktop catches Catalog/Connection load failures and retains its older model flows. The next frontend iteration should expose retry/stale state instead of only writing a debug log.

### 5.5 Model selector behavior

The unified selector groups rows by source and exposes model capability hints where known. It must enforce:

- Control Plane default is always represented by `control-plane-default/server-default` and sends no model override.
- Server Connection models are selectable only when the Connection is active.
- Device models are selectable only when their local credential state is usable, unless the provider is explicitly credentialless.
- Catalog models are discovery-only and must render disabled with a Connect action.
- Unknown capability fields mean unknown. Do not label a model as lacking tools, reasoning, or vision solely because the Catalog omitted a flag.
- Search matches provider display name, model display name, and model ID.
- A selected value is displayed as `<Connection or provider name> / <model display name>`; developer details may additionally show IDs.

### 5.6 Run request mapping

The frontend must derive the request from the selected row source, not from visual labels:

| Selected source | `modelRequest` sent to Waggle |
| --- | --- |
| Control Plane default | Omit `modelRequest`. |
| Server Connection | `{ connectionId, modelId, settings? }` |
| Device provider with env ref | `{ providerId, providerKind, modelId, baseUrl?, credential: { type: "env_ref", envKey }, settings? }` |
| Device provider with local key | Same provider fields plus `credential: { type: "inline_api_key", apiKey, persist: false }`; obtain the key just in time from Electron main. |
| Catalog discovery row | Never submit; open the Connect flow. |

Server Connection example:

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

When `connectionId` is present, do not send `providerId`, `providerKind`, `baseUrl`, or `credential`. The backend intentionally rejects mixed authority with HTTP `409` and `run_model_policy_denied`.

### 5.7 Connect and manage flows

#### Device-local flow, implemented now

The current Desktop dialog creates a device provider with provider ID, display name, adapter kind, base URL, model ID/name, and either an environment reference or local key. The renderer sends the save request through the preload bridge. Electron main owns config and credential writes; the renderer clears the key input after completion.

Device configuration is used as a per-Run compatibility/BYOK path. It does not create a server Model Connection.

#### Server Connection flow, next frontend iteration on delivered APIs

The frontend may add a `Save on this server` mode with this sequence:

1. User chooses a Catalog provider or Custom provider.
2. User chooses one or more model IDs and a default model.
3. User chooses system, project, or user scope.
4. User selects an environment reference, external secret reference, or an allowed credentialless mode.
5. Frontend calls `client.models.saveConnection(request)`.
6. On success, reload Connections, select `connection:<returned id>`, and leave the Catalog row as discovery-only.

The server API does not accept a raw key for persistent Connections. Therefore the frontend must not offer `Store API key on server` until a separate encrypted-key ingestion and rotation contract exists. Local-key mode remains device-only and run-ephemeral.

Editing a Connection uses `saveConnection` with the same `id`; the current API is an upsert and preserves `createdAt`. Enable/disable uses `setConnectionStatus`. Delete is not available in this iteration.

### 5.8 Catalog and custom Connection forms

For `source: "catalog"`:

- provider and model choices come from the returned Catalog;
- send the current `catalog.version` for traceability;
- the server uses its current Catalog model definitions and canonical provider kind;
- a client-provided model definition is only a requested model-ID set, not authoritative metadata;
- base URL defaults from the Catalog when available, but may be supplied for an approved gateway.

For `source: "custom"`:

- require provider ID, display name, explicit adapter kind, at least one model ID, and credential mode;
- require `baseURL` for OpenAI-compatible and Ollama kinds;
- label HTTP as local-only and reject non-local plain HTTP before submission;
- never place credentials in URL userinfo or query parameters.

### 5.9 Refresh and invalidation

Reload Catalog and Connections after:

- Control Plane URL/token reconnect succeeds;
- Connection create/update succeeds;
- Connection status changes;
- the user invokes Retry/Refresh;
- a Run fails because a Connection is missing or disabled.

Catalog `version` is the cache key. `generatedAt` is informational and must not invalidate an otherwise identical Catalog. Do not poll continuously in the minimum implementation; refresh on the lifecycle events above.

### 5.10 Error mapping

Connection-management routes return a compact `{ error, ...details }` body. Frontends should map known codes to corrective actions and retain the server message/details for diagnostics:

| HTTP/code | User action |
| --- | --- |
| `400 invalid_model_connection_request` | Keep form values and highlight missing/invalid fields. |
| `400 model_catalog_provider_not_found` | Refresh Catalog and require provider reselection. |
| `400 model_connection_requires_models` | Require at least one model. |
| `400 model_connection_default_model_not_found` | Reset the default to one of the selected models. |
| `400 model_connection_requires_base_url` | Focus the base URL field. |
| `400 unsafe_model_base_url` | Explain accepted HTTPS or local HTTP endpoints. |
| `400 model_connection_requires_credential_ref` | Require env/secret reference for this provider. |
| `404 model_connection_not_found` | Refresh Connections and clear the stale selection. |
| `409 run_model_policy_denied` | Inspect `details.reason`; recover selection or scope instead of retrying unchanged. |

Relevant `details.reason` values include `model_connection_not_found`, `model_connection_disabled`, `model_connection_scope_denied`, `model_not_available_on_connection`, and `model_connection_cannot_be_combined_with_inline_provider_fields`.

Do not classify these deterministic validation/policy failures as transient network failures. Unknown `5xx`, connection loss, and timeouts may use the normal retry path.

### 5.11 Frontend security requirements

- Renderer state, localStorage, logs, telemetry, crash reports, URL parameters, and query caches must not contain raw provider keys.
- Read a device key from Electron main only while constructing the Run request; clear references after the request settles.
- Never render `secretRef` as a credential value. At most show its source type and a non-sensitive label.
- Do not trust frontend filtering as scope enforcement. The backend enforces scope during Run resolution.
- The current list endpoint returns repository-visible Connections without tenant authorization filtering. Do not expose the service to untrusted multi-tenant clients until backend authorization/filtering is implemented.
- Redact request bodies from diagnostics whenever `inline_api_key` is present.

### 5.12 Frontend delivery slices

Recommended task order for the next Desktop iteration:

1. Add explicit loading/stale/retry state around Catalog and Connections.
2. Refresh server model state on reconnect and mutations.
3. Add Catalog-to-Connection form for env/secret/credentialless modes.
4. Add server Connection edit and enable/disable controls.
5. Add deterministic error-code mapping and stale-selection recovery.
6. Add component, store, request-mapping, and live Control Plane tests from Section 7.

Server-side encrypted raw-key storage, OAuth, provider health probes, delete, fallback routing, and cost controls are separate later slices, not hidden requirements of this frontend handoff.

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
- Catalog and Connections load in parallel and do not block loading device providers.
- An older server without Model APIs retains Control Plane default and device-provider behavior.
- Two active Connections for the same provider remain separate selectable rows.
- Server Connection selection sends only `connectionId` and `modelId`.
- Device-local selection sends `providerKind` and never puts a key in renderer persistence.
- Missing/disabled Catalog entries cannot be selected for a Run.
- A selected Connection that disappears or becomes disabled blocks submission without discarding composer text.
- Catalog refresh preserves a valid selected Connection and invalidates only stale selections.
- Known API error codes map to the corrective actions in Section 5.10.
- Connection create/update/status success triggers a Connection reload.
- Renderer diagnostics and captured requests redact `inline_api_key` values.
- Existing Control Plane default and local Z.ai flows continue to work.

Minimum automated frontend test layers:

| Layer | Required cases |
| --- | --- |
| Pure mapper/store tests | Merge order, stable IDs, duplicate-provider Connections, disabled Catalog rows, stale selection. |
| Request-builder tests | Default omission, server `connectionId` request, env-ref request, local ephemeral-key request, no mixed authority. |
| Component tests | Loading, empty, disabled, search, retry, Connect action, enable/disable state. |
| SDK/mock HTTP tests | Catalog/list/create/get/status routes and known error bodies. |
| Packaged live smoke | Connect to rebuilt Docker Waggle, load Catalog, register env-ref Connection, select it, create a real Run, inspect RunModelSurface/evidence. |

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

## 9. Implementation and ownership map

| Concern | Source of truth |
| --- | --- |
| Public types | `packages/protocol/src/model.ts` |
| Catalog generation | `packages/runtime-pi/src/pi-model-catalog.ts` |
| Runtime provider/model binding | `packages/runtime-pi/src/pi-model-gateway.ts` |
| HTTP routes and persistent request validation | `apps/control-plane/src/http/model-http-routes.ts` |
| Per-Run request parsing and URL safety | `apps/control-plane/src/request-parsers.ts` |
| Connection scope/model/credential resolution | `packages/core/src/models/run-model-resolver-service.ts` |
| API integration tests | `test/controlPlaneApp.test.mjs` |
| Runtime adapter tests | `test/piModelGateway.test.mjs` |
| SDK public contracts and methods | `waggle-sdk/src/contracts/index.ts`, `waggle-sdk/src/client/index.ts` |
| Desktop model view model and merge | `waggle-desktop/src/features/models/model-provider-catalog.ts`, `waggle-desktop/src/app/state/ui-store.ts` |
| Desktop server load lifecycle | `waggle-desktop/src/shared/waggle/WaggleRuntimeProvider.tsx` |
| Desktop Run request mapping | `waggle-desktop/src/features/runs/composer-run-request.ts`, `waggle-desktop/src/shared/waggle/runtime-store.ts` |
| Desktop model configuration UI | `waggle-desktop/src/features/models/components/ModelProviderControls.tsx` |

Repository ownership remains separated: Waggle owns protocol execution and governance, the SDK owns typed HTTP access, and Desktop owns UI state and device credential handling. Contract changes must update all affected repositories and pass the cross-repository drift checks before release.
