# Current Implementation

BeeLoop v0.5 is a TypeScript-first Agent Harness contract skeleton. The current executable pieces are pure/metadata-oriented contracts for SDK types, optional capability-token issuance, parsed unified AgentPackage author source compilation into v0.5 manifests, tool registry validation, single-entry AgentPackage validation, Permission Guard decisions, Product Integration/Product Boundary validation, in-memory MVP repository contracts, AgentSession/RunnerWorker/ExecutionEnvironment seams, sandbox/network plans, PI adapter seams, diagnostics, tests, typecheck, and build verification.

The v0.5 skeleton now also includes RunnerWorkerPool and SandboxProfile config fixtures, session/run route seams, ProductIntegration route seams, canonical AgentPackage route seams under `/beeloop/v1/agent-packages`, product confirmation route seams, Dev Explain route seams, AgentPackage author-source types for agent/team/flow packages, and SDK schema descriptors for ProductIntegration, AgentSession, RunPermissionSnapshot, RunnerWorkerPoolManifest, and SandboxProfile.

The repository does not yet claim a production HTTP server, multipart upload parser, YAML parser, production database client/repository implementation, real runtime loop, Kubernetes Job lifecycle, Tool Proxy network caller, Model Gateway provider integration, memory persistence, trace/audit persistence, or Developer Console UI.

Local contract fixtures are product-agnostic: `examples/sample-agent-package/agent.package.json`, `config/product-integration.sample.v0.5.json`, `config/tool-registry.sample.v0.5.json`, `config/package-registry.sample.v0.5.json`, `config/product-boundary.sample.v0.5.json`, `config/worker-pools.sample.v0.5.json`, and `config/sandbox-profiles.sample.v0.5.json`.
