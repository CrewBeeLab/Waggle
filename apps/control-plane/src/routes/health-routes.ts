import type { ControlPlaneRoute } from "./route-contract.js";

export const healthApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/health", ownerModule: "control-plane", description: "Read Control Plane health and readiness contract", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
