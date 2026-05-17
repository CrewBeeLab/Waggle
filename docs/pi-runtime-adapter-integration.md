# PI Runtime Adapter Integration

PI is BeeLoop's first runtime substrate, not the control plane. BeeLoop owns messages, context packing, tool governance, permission decisions, event/trace/audit boundaries, retry/resume decisions, sandbox assumptions, model gateway access, and package release governance.

The adapter contract requires no built-in PI tools, no extension discovery, no raw model key exposure, no direct Product Tool Provider calls, and full event/tool/message mapping into BeeLoop runtime abstractions.

BeeLoop should not be a wrapper around PI: PI executes the agent loop, while BeeLoop keeps the product-facing control boundary. Tool calls must flow through `RuntimeToolExecutor.execute`, and runner environments keep `PI_BUILTIN_TOOLS_ENABLED=false` so PI built-ins cannot bypass BeeLoop permission and audit contracts.
