# Current Implementation

BeeLoop is a TypeScript-first Agent Harness / Agent Control Plane contract skeleton aligned to Product Positioning v0.7. The current executable pieces are pure/metadata-oriented contracts for SDK types, RunPermissionBoundary compilation, parsed unified AgentPackage author source compilation into manifests, tool registry validation, single-entry AgentPackage validation, Permission Guard decisions, ProductIntegration validation, in-memory MVP repository contracts, AgentSession/RunnerWorker/ExecutionEnvironment seams, sandbox/network plans, PI adapter seams, diagnostics, tests, typecheck, and build verification.

The skeleton now also includes RunnerWorkerPool and SandboxProfile config fixtures, session/run route seams, ProductIntegration route seams, canonical AgentPackage route seams under `/beeloop/v1/agent-packages`, product confirmation route seams, Dev Explain route seams, AgentPackage author-source types for agent/team/flow packages, and SDK schema descriptors for ProductIntegration, AgentSession, RunPermissionBoundary, RunnerWorkerPoolManifest, and SandboxProfile.

The repository does not yet claim a production HTTP server, multipart upload parser, YAML parser, production database client/repository implementation, real runtime loop, Kubernetes Job lifecycle, Tool Proxy network caller, Model Gateway provider integration, memory persistence, trace/audit persistence, or Developer Console UI.

Local contract fixtures are product-agnostic: `examples/sample-agent-package/agent.package.json`, `config/product-integration.sample.json`, `config/tool-registry.sample.json`, `config/package-registry.sample.json`, `config/worker-pools.sample.json`, and `config/sandbox-profiles.sample.json`.
