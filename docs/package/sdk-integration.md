# Waggle SDK External Product Integration Guide

This guide is for Waggle Desktop and external products such as Honeydo. The Waggle package runs the Control Plane. Products integrate through the public npm package `@crewbeelab/waggle-sdk`; they must not import Waggle core/runtime/control-plane internals.

## Current implementation baseline

| Item | Current value |
| --- | --- |
| Waggle Control Plane | `0.7.0` |
| Public SDK | `@crewbeelab/waggle-sdk` `0.8.x`; sibling repo currently `0.8.2` |
| Default local API | `http://127.0.0.1:8080` |
| Interaction entrypoint | `@crewbeelab/waggle-sdk/interactive` |
| Product capability entrypoints | `@crewbeelab/waggle-sdk/provider`, `@crewbeelab/waggle-sdk/provider-http`, `@crewbeelab/waggle-sdk/provider-client` |

Boundaries:

- The SDK calls the Control Plane over HTTP/SSE only.
- The SDK does not compile `RunPermissionBoundary`, replace Tool Proxy, run Agent runtime, or own business data.
- Product Backend owns business data and final business writes.
- Waggle owns runtime governance, RunPermissionBoundary, Tool Proxy, trace, audit, and evidence.

## Integration shapes

### Waggle Desktop

Waggle Desktop is a product client where users talk with Agents. It uses the SDK to connect to a local or remote Control Plane, resolve a Project, create Runs, watch RunEvents, show confirmations, and fetch evidence. Desktop does not need `workspaceId` and must not import Waggle core.

### Honeydo or another product

External products usually integrate through two paths:

| Path | Location | Purpose |
| --- | --- | --- |
| Product UI / Backend -> Waggle | Product frontend or backend | Create Project / Run, stream events, show confirmations, fetch evidence. |
| Product Provider -> Waggle Tool Proxy | Product backend service | Expose product tools, context, callbacks, and confirmation descriptions. |

Final business writes remain product-owned.

## Install SDK

```bash
pnpm add @crewbeelab/waggle-sdk
```

Verify the Control Plane:

```bash
curl http://127.0.0.1:8080/waggle/v1/health
curl http://127.0.0.1:8080/waggle/v1/doctor
```

## Project / Run / events

```ts
import { createWaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";

const waggle = createWaggleInteractiveClient({
  apiBaseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8080",
  auth: { type: "none" }
});

const doctor = await waggle.doctor();
if (doctor.status !== "ok") throw new Error("Waggle Control Plane is not ready");

const project = await waggle.resolveProject({
  displayName: "Honeydo default project",
  templateId: "product-provider-default"
});

const run = await waggle.createRun({
  projectId: project.projectId,
  agentPackageId: "honeydo.todo-manager",
  actorRef: "user:yong",
  input: { task: "Organize my todos for this week" },
  idempotencyKey: "honeydo:user:yong:msg:001"
});

for await (const state of waggle.watchRun(run.runId)) {
  console.log(state.status, state.lastSequence, state.pendingConfirmations.length);
}

const evidence = await waggle.fetchEvidence(run.runId);
```

Production notes:

- Use a stable `idempotencyKey` for product-message retries.
- Map the product user to `actorRef`, for example `user:<product-user-id>`.
- Store Project mapping in the product backend using `external` / metadata.
- Product UI should show product semantics, not raw tool names or governance internals.

## Product Provider

Use the SDK to define a ProviderBundle and expose a HTTP Provider Router from the product backend.

```ts
import { createProviderServer, defineProviderBundle } from "@crewbeelab/waggle-sdk/provider";
import { createHttpProviderRouter } from "@crewbeelab/waggle-sdk/provider-http";

const bundle = defineProviderBundle({
  schemaVersion: "waggle.provider-bundle.v0.2",
  providerId: "honeydo",
  version: "0.1.0",
  displayName: "Honeydo Provider",
  transport: {
    protocol: "http",
    baseUrl: "https://honeydo.example/waggle-provider/v1",
    auth: { mode: "service_token", credentialScope: "provider_transport_only" }
  },
  capabilities: { tools: [], contexts: [], callbacks: [], confirmations: [] },
  compatibility: { waggleProtocol: "waggle.v1alpha7", providerSchema: "waggle.provider-bundle.v0.2" }
});

const provider = createProviderServer({ bundle });

provider.tool("honeydo.todo.search", {
  description: "Search user todos",
  namespace: "honeydo.todo",
  version: "0.1.0",
  effect: "read",
  riskLevel: "low",
  inputSchema: { type: "object" },
  outputSchema: { type: "object" },
  requiredScope: "todo:read",
  confirmationRequired: false,
  resourceScopes: ["todos"],
  implementationEndpoint: "/tools/invoke",
  auditPolicy: "summary",
  timeoutMs: 10000,
  retryPolicy: { maxAttempts: 1 },
  directBusinessWrite: false,
  toolProxyRequired: true
}, async (_ctx, payload) => {
  return { status: "ok", output: { items: [] }, metadata: { query: payload.input } };
});

export const router = createHttpProviderRouter(provider, {
  auth: { mode: "service_token", token: process.env.WAGGLE_PROVIDER_TOKEN! }
});
```

Mount `router.fetch(request)` in the product backend. It handles `/health`, `/capabilities/resolve`, `/tools/invoke`, `/contexts/fetch`, `/callbacks/deliver`, and `/confirmations/describe`.

## Register Provider in Waggle

```ts
import { createWaggleClient } from "@crewbeelab/waggle-sdk/client";
import { registerProviderBundle, installProvider, createProviderAvailability } from "@crewbeelab/waggle-sdk/provider-client";

const client = createWaggleClient({ baseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8080", auth: { type: "none" } });

await registerProviderBundle(client, bundle);

const installation = await installProvider(client, {
  providerId: "honeydo",
  providerVersion: "0.1.0",
  externalSystemId: "honeydo-prod",
  tenantRef: "tenant:yong",
  authRef: "env:WAGGLE_PROVIDER_TOKEN",
  transport: {
    protocol: "http",
    baseUrl: "https://honeydo.example/waggle-provider/v1",
    auth: { mode: "service_token", credentialScope: "provider_transport_only" }
  }
});

await createProviderAvailability(client, {
  providerInstallationId: installation.id,
  scope: { type: "tenant", tenantRef: "tenant:yong" },
  allowedCapabilities: ["honeydo.todo.search"],
  status: "active"
});
```

`ProviderAvailability` is only a candidate scope. Runtime permission is resolved by Waggle into `RunProviderSurface` and `RunPermissionBoundary`, then enforced through Tool Proxy.

## Acceptance checklist

- Control Plane `/health` and `/doctor` are OK.
- SDK `doctor()` returns `status: ok`.
- Project can be created or reused.
- Run can be created and event stream reaches UI.
- Confirmations can be displayed and decided in product UI.
- Evidence can be fetched by runId.
- Provider `/health` is reachable.
- Provider tool calls go through Waggle Tool Proxy.
- Product Backend remains the owner of business database writes.
