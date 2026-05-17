# PI Runtime Adapter Integration

PI is BeeLoop's first runtime substrate, not the control plane. BeeLoop owns messages, context packing, tool governance, permission decisions, event/trace/audit boundaries, retry/resume decisions, sandbox assumptions, model gateway access, and package release governance.

The adapter contract requires no built-in PI tools, no extension discovery, no raw model key exposure, no direct Product Tool Provider calls, and full event/tool/message mapping into BeeLoop runtime abstractions.
