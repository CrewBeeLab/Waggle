# Waggle Dev Workspace Rules

This workspace contains two sibling repositories:

- `waggle/`: Waggle Control Plane and runtime implementation.
- `wagge-ai-sdk/`: public `@waggle-ai/sdk` developer interface.

## Product boundary

Waggle is a governed Agent Control Plane.
The SDK is the public integration layer.
The SDK must not import Waggle core.
Waggle core must not import the public SDK.

## Protocol source

Canonical public contracts live in `waggle/packages/protocol` once the protocol split is completed. Until then, existing Waggle contracts under `waggle/packages/sdk` are migration source material, not the final public SDK boundary.

SDK generated types and validators must match protocol artifacts.

## Dependency rules

- `waggle/packages/core` may import protocol.
- `wagge-ai-sdk/packages/sdk` may import generated protocol artifacts.
- `wagge-ai-sdk/packages/sdk` must not import `waggle/packages/core`.
- `waggle/packages/core` must not import `@waggle-ai/sdk`.
- `waggle/packages/runtime-pi` is the only package allowed to import PI packages.

## Before changing contracts

1. Update protocol schemas.
2. Update OpenAPI components.
3. Update SDK generated types.
4. Update contract fixtures.
5. Run `pnpm test:contract`.

## Forbidden concepts

Do not reintroduce CapabilityToken as a product/API concept.
Use RunPermissionBoundary.
Do not add `agentId` or `mode` to RunRequest.
Do not add `allowedAgents` or `allowedModes` to ToolDefinition.
Do not create `product.api.call`, `execute_anything`, `manage_everything`, `raw_sql`, or arbitrary URL fetch examples.

## Safety rules

Product Backend owns business data and final business writes.
Waggle owns runtime governance.
Runtime owns execution mechanics only.
Tool calls must go through Tool Proxy.
Business writes must use BusinessEffectProposal + product-owned confirmation.
