import type { ControlPlaneRoute } from "./route-contract.js";

export const workerApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/worker-pools", ownerModule: "workers", description: "List RunnerWorker pools", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/worker-pools/:poolId", ownerModule: "workers", description: "Read RunnerWorker pool metadata", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/sandbox-profiles", ownerModule: "sandbox", description: "List SandboxProfiles", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
