import type { ControlPlaneRoute } from "./route-contract.js";

export const workerApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/worker-pools", ownerModule: "workers", description: "List RunnerWorker pools", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/worker-pools/:poolId", ownerModule: "workers", description: "Read RunnerWorker pool metadata", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/workers", ownerModule: "workers", description: "List RunnerWorkers and heartbeat status", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/workers/:workerId", ownerModule: "workers", description: "Read RunnerWorker metadata and assignments", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/workers/:workerId/execute-next", ownerModule: "workers", description: "Claim and execute the next queued run for a local RunnerWorker", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/runtime-adapters", ownerModule: "runtime", description: "List RuntimeAdapter contracts", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/runtime-adapters/:adapterId/health", ownerModule: "runtime", description: "Read RuntimeAdapter health", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/sandbox-profiles", ownerModule: "sandbox", description: "List SandboxProfiles", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
