export const toolProxyPipeline = [
  "PI Adapter intercepts tool call",
  "BeeLoop Tool Proxy receives request",
  "Permission Guard evaluates request",
  "Schema Validator validates input",
  "Capability Token Validator checks run scope",
  "Rate Limiter checks budgets",
  "Product API or BeeLoop internal tool executes",
  "Result Redactor filters output",
  "Trace and Audit records are written",
  "Result returns to Agent"
] as const;

export const permanentlyDeniedTools = [
  "shell.exec",
  "fs.read",
  "fs.write",
  "http.fetch_any",
  "database.query",
  "redis.query",
  "object_store.raw",
  "kubernetes.api",
  "docker.sock",
  "agent_package.update",
  "permission_policy.update",
  "model_provider.update",
  "settings.update"
] as const;
