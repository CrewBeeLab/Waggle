# Testing Strategy

v0.5 tests focus on product-agnostic contracts: schema validation, Product Integration/Product Boundary validation, RunPermissionBoundary and optional CapabilityToken carrier, Permission Guard, Tool Registry, Tool Proxy seams, Package Registry, AgentSession/RunnerWorker/ExecutionEnvironment seams, Context Packager, Memory policy, Sandbox builders, Runtime Adapter contracts, Trace/Audit redaction, and naming lint.

Integration tests use mock products: mock Product Backend creates a run, mock Product Tool Provider receives governed calls, disallowed namespaces are denied, business writes stay product-owned, memory remains isolated, callbacks are idempotent, and sandbox egress remains restricted.
