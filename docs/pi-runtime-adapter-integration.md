# PI Runtime Adapter Integration

PI is Waggle's first runtime substrate, not the control plane. Waggle owns messages, context packing, tool governance, permission decisions, event/trace/audit boundaries, retry/resume decisions, sandbox assumptions, model gateway access, and package release governance.

The adapter contract requires no built-in PI tools, no extension discovery, no raw model key exposure, no direct Product Tool Provider calls, and full event/tool/message mapping into Waggle runtime abstractions.

Waggle should not be a wrapper around PI: PI executes the agent loop, while Waggle keeps the product-facing control boundary. Tool calls must flow through `RuntimeToolExecutor.execute`, and runner environments keep `PI_BUILTIN_TOOLS_ENABLED=false` so PI built-ins cannot bypass Waggle permission and audit contracts.

## Required production implementation

The adapter now has a local executable `PiCoreAdapter.execute()` path through `@earendil-works/pi-agent-core` and a faux Model Gateway provider. Production readiness still requires provider-backed execution rather than only local faux-model execution:

1. `PiCoreAdapter` must keep invoking the real PI core agent loop for run execution. It must not regress to `createExecutionPlan()`-only or `executesPiCore: false` planning state.
2. PI message, tool, model, and event streams must be translated into Waggle-owned records: `RunEvent`, `RunTraceEvent`, `ToolCall`, `PermissionDecision`, and audit records.
3. PI tool calls must be bridged only through `RuntimeToolExecutor.execute`; PI built-ins, extension discovery, shell/file/network defaults, and direct Product Tool Provider calls remain disabled unless a future RunPermissionBoundary explicitly allows a governed tool path.
4. Abort, timeout, failure, retry, and resume behavior must be owned by Waggle run lifecycle state, not by PI local session files.

## Required model gateway implementation

Waggle needs a real model selection and credential path before PI-backed execution can be production-used:

1. Control Plane config must define a default Waggle model provider/model for direct Waggle agent usage.
2. `AgentRun` creation must accept validated per-run model selection for product integrations that need product-specific model routing, such as Honeydo / PlanBee.
3. The Model Gateway must resolve credentials from product-owned configuration, secret store, or a scoped internal provider bridge. Raw provider API keys must never be exposed to AgentPackage code, runner process state, model context, trace payloads, or the public SDK.
4. The PI model bridge must bind the resolved model config into PI SDK calls while preserving Waggle trace/audit and redaction boundaries.
