# @waggle-ai/sdk Public Surface

Stable public surface target:

- `createWaggleClient`
- `client.health`
- `client.productIntegrations`
- `client.agentPackages`
- `client.tools`
- `client.sessions`
- `client.runs`
- `client.traces`
- `client.audits`
- `client.explain`
- `contracts`
- `schemas`
- `validators`
- `events`
- `tool-provider`
- `webhooks`
- `testing`
- `errors`

The SDK must not expose Waggle repository interfaces, Fastify route handlers, core service classes, runtime adapter internals, PI adapters, runner-worker internals, database schema internals, Kubernetes builders, Tool Proxy implementation, or the final permission decision engine.
