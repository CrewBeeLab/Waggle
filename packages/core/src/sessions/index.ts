export * from "./session-run-repository-service.js";

export const agentSessionResponsibilities = [
  "bind product session to BeeLoop AgentSession",
  "hold conversation context and compacted summaries",
  "reference execution environment and sandbox/native runtime state",
  "hold SessionPermissionState and active RunPermissionBoundary refs",
  "own multiple AgentRuns without implying one process per run",
  "persist tool, permission, trace, and audit pointers"
] as const;

export const agentSessionContractPlan = {
  unit: "AgentSession",
  packageBinding: "session.packageRef",
  processBoundary: "not_a_process",
  runCardinality: "one_session_to_many_runs",
  contextOwner: "beeloop_session_registry",
  implementationStatus: "contract_skeleton"
} as const;
