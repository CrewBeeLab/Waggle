# Testing Strategy

v0.4 tests focus on product-agnostic contracts: schema validation, Product Boundary validation, Capability Token, Permission Guard, Tool Registry, Tool Proxy seams, Package Registry, Context Packager, Memory policy, Sandbox builders, Runtime Adapter contracts, Trace/Audit redaction, and naming lint.

Integration tests use mock products: mock Product Backend creates a run, mock Product Tool Provider receives governed calls, disallowed namespaces are denied, business writes stay product-owned, memory remains isolated, callbacks are idempotent, and sandbox egress remains restricted.
