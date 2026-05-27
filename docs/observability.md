# Observability Baseline

Waggle emits logs, metrics, and traces for run lifecycle, tool calls, permission decisions, sandbox lifecycle, memory recall, model calls, callbacks, package releases, evals, and audits.

## Metrics

```text
waggle_run_total
waggle_run_failed_total
waggle_tool_call_total
waggle_tool_denied_total
waggle_permission_decision_total
waggle_sandbox_start_duration_ms
waggle_model_call_duration_ms
waggle_memory_recall_duration_ms
waggle_callback_failed_total
```

OpenTelemetry Collector is the vendor-neutral export boundary.
