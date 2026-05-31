import type { RunnerSchedulingInput, RunnerWorkerPoolManifest } from "@crewbeelab/waggle-protocol";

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

export interface WorkerPoolSelectionResult {
  readonly selectedPoolId?: string;
  readonly reason: "matched_required_profile" | "matched_runtime_and_isolation" | "no_compatible_pool";
  readonly consideredPoolIds: readonly string[];
}

export function selectWorkerPool(input: RunnerSchedulingInput, pools: readonly RunnerWorkerPoolManifest[]): WorkerPoolSelectionResult {
  const compatible = pools.filter((pool) =>
    pool.workerProfile === input.workerProfile &&
    pool.runtimeAdapters.includes(input.runtimeAdapter) &&
    pool.isolationProfiles.includes(input.isolationProfile)
  );
  const affinityMatched = compatible.find((pool) => input.requiresSessionAffinity ? pool.sessionAffinity === "required" : true);
  const selected = affinityMatched ?? compatible[0];
  if (selected === undefined) {
    return { reason: "no_compatible_pool", consideredPoolIds: pools.map((pool) => pool.poolId) };
  }
  return {
    selectedPoolId: selected.poolId,
    reason: selected.workerProfile === input.workerProfile ? "matched_required_profile" : "matched_runtime_and_isolation",
    consideredPoolIds: compatible.map((pool) => pool.poolId)
  };
}
