# Testing Strategy

Tests focus on v0.7 product positioning contracts: schema validation, ProductIntegration validation, required RunPermissionBoundary, Permission Guard, Tool Registry, Tool Proxy seams, Package Registry, AgentSession/RunnerWorker/ExecutionEnvironment seams, Context Packager, Memory policy, Sandbox builders, Runtime Adapter contracts, Trace/Audit redaction, and naming lint.

Integration tests use mock products: mock Product Backend creates a run, mock Product Tool Provider receives governed calls, disallowed namespaces are denied, business writes stay product-owned, memory remains isolated, callbacks are idempotent, and sandbox egress remains restricted.
