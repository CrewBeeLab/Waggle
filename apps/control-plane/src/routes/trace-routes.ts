import type { ControlPlaneRoute } from "./route-contract.js";

export const traceApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/runs/:runId/tool-calls", ownerModule: "trace", description: "Read tool call trace entries for a run", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/permission-decisions", ownerModule: "trace", description: "Read Permission Guard decisions for a run", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/audit", ownerModule: "audit", description: "Read audit records for a run", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/memory-events", ownerModule: "trace", description: "Read memory recall and proposal trace entries for a run", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
