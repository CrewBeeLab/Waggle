import type { ControlPlaneRoute } from "./route-contract.js";

export const devApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/dev/runtime-adapters", ownerModule: "runtime", description: "Read runtime adapter contract metadata", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/dev/schema-contracts", ownerModule: "schemas", description: "Read SDK schema contract metadata", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/dev/explain/permission", ownerModule: "permissions", description: "Explain a RunPermissionBoundary or Tool Permission decision", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/dev/explain/sandbox", ownerModule: "sandbox", description: "Explain SandboxProfile selection and denial reasons", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/dev/explain/scheduler", ownerModule: "workers", description: "Explain RunnerWorker scheduling", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/dev/explain/session-world", ownerModule: "sessions", description: "Explain AgentSessionWorld resolution", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
