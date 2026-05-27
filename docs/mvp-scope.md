# MVP Scope

The active MVP scope is defined by `docs/mvp-prd.md` and planned in `docs/mvp-production-plan.md`.

Current scope emphasizes a production-usable, product-agnostic Agent Harness / Agent Control Plane skeleton: ProductIntegration, AgentPackage registry, AgentSession, AgentRun, RunPermissionBoundary, Tool Proxy, Permission Guard, RunnerWorker, SandboxProfile, PI runtime adapter, Trace/Audit, Eval/Release, Dev Console diagnostics, and private deployment hardening. Product-specific examples such as first-product integrations belong in docs or examples, not in core/sdk/runtime/config surfaces.
