import type { ControlPlaneRoute } from "./route-contract.js";

export const releaseApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/releases", ownerModule: "release", description: "List package release records", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/releases/:releaseId", ownerModule: "release", description: "Read a package release record", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/releases/:releaseId/rollback", ownerModule: "release", description: "Rollback a release record", audience: "admin", implementationStatus: "contract_skeleton" }
];
