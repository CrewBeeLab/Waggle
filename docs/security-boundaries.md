# BeeLoop Security Boundaries

BeeLoop is safe only if the Agent cannot cross infrastructure and product boundaries even when it tries. The following constraints are encoded in `config/security.policy.v0.3.json`, `examples/planbee-agent/agent.package.json`, `packages/core/src/permissions/permission-guard.ts`, and the Permission Guard tests.

## Default-deny model

Unknown tools, unknown modes, expired tokens, mismatched agents, and protected tool families are denied. High-risk tools must either be denied or routed to explicit confirmation; they cannot be silently allowed.

## Protected tool families

The v0.3 protected families are:

```text
fs.*
shell.*
database.*
network.*
http.fetch_any
redis.*
object_store.*
kubernetes.*
docker.*
agent_package.*
permission_policy.*
tool_registry.*
model_gateway.keys.*
model_provider.*
sandbox.escape
settings.update
```

These are denied by policy and must never be added to PlanBeeAgent's allowed tool list.

## Sandbox assumptions

Agent sandboxes are disposable. They can receive run input, read-only package material, temporary scratch space, the BeeLoop Tool Proxy, and the BeeLoop Model Gateway. They cannot access host files, environment secrets, business databases, Redis, Docker socket, Kubernetes API, arbitrary network, package mutation endpoints, or permission mutation endpoints.

## Memory rules

Session memory may be injected by Context Packager. Long-term memory writes are proposal-only through governed memory tools; raw long-term memory writes and deletes are not exposed to Agents.

## Product write rules

BeeLoop may help create candidates, drafts, and action plans. Final database mutations for PlanBee remain PlanBee Backend operations after user confirmation. BeeLoop must not own or bypass this confirmation path.
