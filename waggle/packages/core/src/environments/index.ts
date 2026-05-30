export const executionEnvironmentTypes = ["product_api", "project_workspace", "native_harness", "sandbox", "eval"] as const;

export const executionEnvironmentContractPlan = {
  unit: "ExecutionEnvironment",
  belongsTo: "AgentSession",
  processBoundary: "optional",
  examples: executionEnvironmentTypes,
  implementationStatus: "contract_skeleton"
} as const;

export const executionEnvironmentResponsibilities = [
  "represent the system world an AgentSession can operate",
  "bind product_api, project_workspace, native_harness, sandbox, or eval state",
  "avoid treating every environment as a process",
  "provide scheduler and permission compiler inputs"
] as const;
