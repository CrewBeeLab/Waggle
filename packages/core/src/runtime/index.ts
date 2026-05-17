import type { RunStatus } from "@crewbeelab/beeloop-sdk";

export * from "./run-orchestrator.js";
export * from "./runtime-adapter.js";
export * from "./runtime-adapter-registry.js";
export * from "./runtime-event-sink.js";
export * from "./runtime-tool-executor.js";

export const runLifecycle: RunStatus[] = [
  "created",
  "queued",
  "validating",
  "package_loading",
  "policy_compiling",
  "capability_issued",
  "sandbox_starting",
  "context_packing",
  "running",
  "waiting_tool",
  "waiting_permission",
  "waiting_product_confirmation",
  "streaming",
  "completed",
  "failed",
  "cancelled",
  "expired"
];

export const runRuntimeResponsibilities = [
  "validate product caller",
  "load package version and product integration",
  "compile run permission boundary",
  "issue optional capability token carrier",
  "assign runner worker and sandbox policy",
  "pack context",
  "start runtime adapter session",
  "handle model and tool events",
  "emit product callbacks",
  "persist trace",
  "complete run and apply worker lifecycle policy"
] as const;
