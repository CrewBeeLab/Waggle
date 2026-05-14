# Observability Baseline

BeeLoop emits logs, metrics, and traces for run lifecycle, tool calls, permission decisions, sandbox lifecycle, memory recall, model calls, callbacks, package releases, evals, and audits.

## Metrics

```text
beeloop_run_total
beeloop_run_failed_total
beeloop_tool_call_total
beeloop_tool_denied_total
beeloop_permission_decision_total
beeloop_sandbox_start_duration_ms
beeloop_model_call_duration_ms
beeloop_memory_recall_duration_ms
beeloop_callback_failed_total
```

OpenTelemetry Collector is the vendor-neutral export boundary.
