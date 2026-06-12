# Architecture

Waggle is a product-native governed Agent Harness / Agent Control Plane. Product UI and Product Backend create sessions/runs and receive callbacks; Waggle validates AgentPackage, ProductIntegration, Tool Registry, required RunPermissionBoundary, sandbox policy, runtime adapter, trace, audit, eval, proposal, and release contracts.

Core package boundaries remain small: `packages/protocol`, `packages/core`, and `packages/runtime-pi`. Product-specific Agent Packages and Tool Providers live outside Waggle core and are represented locally only by sample/template/mock fixtures.

The implementation architecture follows this stable split:

- `packages/protocol` owns external TypeScript contracts, schema descriptors, and client seams.
- `packages/core` owns product-agnostic governance rules, registries, sessions, runs, permissions, runtime contracts, storage seams, trace/audit seams, memory, proposals, eval, and release logic.
- `packages/runtime-pi` is the only workspace package that may import PI packages; sdk/core stay runtime-agnostic.
- `apps/control-plane` owns Fastify API composition and route seams, with concrete HTTP route registration separated from declarative route inventory.
- `apps/runner` owns the sandbox/run-envelope execution boundary and adapter selection seams.
- `Dockerfile` and `docker-compose.yml` own the current advanced local / single-node server deployment baseline with PostgreSQL.

Agents remain constrained callers: they do not receive product credentials, direct database access, default shell/filesystem/network access, package or permission mutation rights, or authority to bypass Tool Proxy. Product Backend remains responsible for business writes and user confirmation.
