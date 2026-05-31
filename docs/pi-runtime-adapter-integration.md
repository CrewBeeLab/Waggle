# PI Runtime Adapter Integration

PI is Waggle's first runtime substrate, not the control plane. Waggle owns messages, context packing, tool governance, permission decisions, event/trace/audit boundaries, retry/resume decisions, sandbox assumptions, model gateway access, and package release governance.

The adapter contract requires no built-in PI tools, no extension discovery, no raw model key exposure, no direct Product Tool Provider calls, and full event/tool/message mapping into Waggle runtime abstractions.

Waggle should not be a wrapper around PI: PI executes the agent loop, while Waggle keeps the product-facing control boundary. Tool calls must flow through `RuntimeToolExecutor.execute`, and runner environments keep `PI_BUILTIN_TOOLS_ENABLED=false` so PI built-ins cannot bypass Waggle permission and audit contracts.

## Required production implementation

The adapter now has a local executable `PiCoreAdapter.execute()` path through `@earendil-works/pi-agent-core` and a Model Gateway resolver that can bind PI to real provider models. The internal-test default is `providerId: "zai"`, `model: "glm-5.1"`, `baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4"`, with credential resolution through a non-secret env credential ref such as `ZAI_API_KEY`.

1. `PiCoreAdapter` must keep invoking the real PI core agent loop for run execution. It must not regress to `createExecutionPlan()`-only or `executesPiCore: false` planning state.
2. PI message, tool, model, and event streams must be translated into Waggle-owned records: `RunEvent`, `RunTraceEvent`, `ToolCall`, `PermissionDecision`, and audit records.
3. PI tool calls must be bridged only through `RuntimeToolExecutor.execute`; PI built-ins, extension discovery, shell/file/network defaults, and direct Product Tool Provider calls remain disabled unless a future RunPermissionBoundary explicitly allows a governed tool path.
4. Abort, timeout, failure, retry, and resume behavior must be owned by Waggle run lifecycle state, not by PI local session files.

## Required model gateway implementation

Waggle's model selection and credential path now has the first executable slice:

1. Control Plane config defines a default Waggle model provider/model for direct Waggle agent usage and can be overridden by `WAGGLE_MODEL_PROVIDER_ID`, `WAGGLE_MODEL_ID`, `WAGGLE_MODEL_BASE_URL`, `WAGGLE_MODEL_CREDENTIAL_ENV`, and `WAGGLE_MODEL_THINKING_LEVEL`.
2. `AgentRun` creation accepts validated per-run model selection for product integrations that need product-specific model routing, such as Honeydo / PlanBee.
3. The Model Gateway resolves credentials from non-secret refs. The current executable resolver supports env refs; secret-store and product-integration refs are explicit next hardening steps. Raw provider API keys must never be exposed to AgentPackage code, model context, trace payloads, or the public SDK, and run-create parsing rejects raw key fields.
4. The PI model bridge binds the resolved model config into PI SDK calls while preserving Waggle trace/audit and redaction boundaries.
