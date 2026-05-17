# Current Implementation

BeeLoop v0.4 is a TypeScript-first Agent Harness contract skeleton. The current executable pieces are pure/metadata-oriented contracts for SDK types, capability token issuance, tool registry validation, Agent Package validation, Permission Guard decisions, Product Boundary validation, sandbox/network plans, PI adapter seams, diagnostics, tests, typecheck, and build verification.

The repository does not yet claim a production HTTP server, database repositories, real runtime loop, Kubernetes Job lifecycle, Tool Proxy network caller, Model Gateway provider integration, memory persistence, trace/audit persistence, or Developer Console UI.

Local contract fixtures are product-agnostic: `examples/sample-agent-package/agent.package.json`, `config/tool-registry.sample.v0.4.json`, `config/package-registry.sample.v0.4.json`, and `config/product-boundary.sample.v0.4.json`.
