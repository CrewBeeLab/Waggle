import type { ControlPlaneRoute } from "./route-contract.js";

export const runApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "POST", path: "/beeloop/v1/runs", ownerModule: "runtime", description: "Create a governed Agent run", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId", ownerModule: "runtime", description: "Read run metadata", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/runs/:runId/cancel", ownerModule: "runtime", description: "Cancel an active run", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/events", ownerModule: "events", description: "Stream product-facing run events", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/trace", ownerModule: "trace", description: "Read developer trace for a run", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/tool-calls", ownerModule: "tools", description: "Read tool calls for a run", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/permission-decisions", ownerModule: "permissions", description: "Read permission decisions for a run", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/permission-boundary", ownerModule: "permissions", description: "Read RunPermissionBoundary for a run", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
