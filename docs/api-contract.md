# API Contract

BeeLoop exposes product-facing and admin-facing APIs under `/beeloop/v1`. Core API groups are runs, AgentPackages, tools, product boundaries, memory, traces, proposals, releases, and developer diagnostics.

Product callers create sessions/runs through Run API and receive idempotent callbacks through their Product Callback endpoint. Product tools are never called directly by runtime adapters; Tool Proxy calls the Product Tool Provider only after Product Integration/Product Boundary and Permission Guard approval.

v0.5 adds first-class `ProductIntegration`, `AgentSession`, `AgentPackage`, `RunnerWorkerPool`, `SandboxProfile`, and Dev Explain route seams. AgentPackage registry routes are canonical under `/beeloop/v1/agent-packages`. Runs are created inside sessions through `/beeloop/v1/sessions/:sessionId/runs`; direct `/runs` remains a compatibility contract surface until route handlers are implemented. Run permission APIs expose both the compiled `/permission-boundary` and an aggregate `/permissions` view; product-owned confirmation results are represented by `/runs/:runId/confirmations`.
