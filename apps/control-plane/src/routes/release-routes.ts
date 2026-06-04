import type { ControlPlaneRoute } from "./route-contract.js";

export const releaseApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/releases", ownerModule: "release", description: "List package release records", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/releases/:releaseId", ownerModule: "release", description: "Read a package release record", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/releases/:releaseId/rollback", ownerModule: "release", description: "Rollback a release record", audience: "admin" }
];
