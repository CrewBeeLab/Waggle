export const runtimeToolExecutorPipeline = [
  "validate runtime tool execution envelope",
  "evaluate Permission Guard",
  "validate capability token and resource scope",
  "validate tool input schema",
  "check idempotency and rate limit",
  "invoke BeeLoop Tool Proxy",
  "redact tool output for model",
  "write trace and audit events",
  "return PI-safe result"
] as const;

export const runtimeToolExecutorBoundaries = {
  finalPermissionDecisionOwner: "beeloop_permission_guard",
  directPlanBeeApiFromRuntimeAdapter: false,
  directDatabaseAccessFromRuntimeAdapter: false,
  returnsRawToolOutputToModel: false
} as const;
