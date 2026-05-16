# BeeLoop Data Model Baseline

BeeLoop's database stores Agent infrastructure state, not PlanBee business objects. PlanBee Todo, Doc, Chat, and ActionPlan data remain in PlanBee Backend.

## Core tables

```text
agent_packages
agent_package_versions
tool_definitions
tool_versions
permission_policies
agent_runs
run_trace_events
tool_call_logs
capability_tokens
sandbox_runs
memory_records
memory_embeddings
memory_access_logs
change_proposals
eval_runs
release_records
audit_logs
model_provider_configs
```

## Ownership rule

BeeLoop may store IDs, summaries, traces, tool call logs, and memory records under explicit scopes. It must not become the source of truth for PlanBee business entities.

## Current repository boundary

`packages/core/src/storage` currently exposes repository contracts and storage boundary invariants only. PostgreSQL migrations, Redis stores, concrete repositories, and dependency-injected Control Plane wiring remain future implementation work. This keeps the current implementation honest while reserving the mature v0.3 table set listed above.
