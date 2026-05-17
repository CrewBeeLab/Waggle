# Tool Registry

Tool Registry stores tool definitions, schemas, risk/effect metadata, allowed agents/modes, rate/idempotency contracts, and audit redaction policy. BeeLoop built-ins use the `beeloop.*` namespace; product tools use external product namespaces and are treated as opaque strings by core.

Every runtime tool call must enter Tool Proxy, validate schema and capability token, pass Permission Guard and Product Boundary checks, apply rate/idempotency controls, redact results, and append trace/audit events.
