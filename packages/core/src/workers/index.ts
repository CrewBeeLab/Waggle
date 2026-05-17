export const runnerWorkerProfiles = ["product_api", "coding_workspace", "native_harness", "sandbox_job"] as const;

export const runnerWorkerSchedulingDimensions = [
  "runtime_adapter",
  "isolation_profile",
  "execution_environment",
  "risk_level",
  "session_affinity",
  "workspace_affinity",
  "native_harness_requirement"
] as const;

export const runnerWorkerPoolPlan = {
  unit: "RunnerWorker",
  defaultLifecycle: "long_running_worker",
  perRunProcessDefault: false,
  schedulesBy: runnerWorkerSchedulingDimensions,
  profiles: runnerWorkerProfiles,
  implementationStatus: "contract_skeleton"
} as const;

export const runnerWorkerPoolResponsibilities = [
  "schedule AgentRuns onto long-running workers by profile and affinity",
  "preserve native runtime session affinity when required",
  "force sandbox_job workers for high-risk or third-party runs",
  "avoid creating one worker per AgentPackage by default"
] as const;
