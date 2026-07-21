import type { RunStatus } from "@crewbeelab/waggle-protocol";

export * from "./run-orchestrator.js";
export * from "./local-run-execution-service.js";
export * from "./model-runtime-failure.js";
export * from "./runtime-adapter.js";
export * from "./runtime-adapter-registry.js";
export * from "./runtime-event-sink.js";
export * from "./product-tool-provider-client.js";
export * from "./runtime-tool-executor.js";

export const runLifecycle: RunStatus[] = [
  "created",
  "session_resolved",
  "package_loaded",
  "permission_boundary_compiled",
  "context_packed",
  "worker_scheduled",
  "running",
  "waiting_for_tool",
  "waiting_for_confirmation",
  "succeeded",
  "failed",
  "cancelled",
  "expired"
];

export const runRuntimeResponsibilities = [
  "validate product caller",
  "load package version and product integration",
  "compile run-scoped RunPermissionBoundary",
  "assign runner worker and sandbox policy",
  "pack context",
  "start runtime adapter session",
  "handle model and tool events",
  "emit product callbacks",
  "persist trace",
  "complete run and apply worker lifecycle policy"
] as const;
