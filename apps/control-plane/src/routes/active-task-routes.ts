import type { ControlPlaneRoute } from "./route-contract.js";

export const activeTaskApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/active-tasks", ownerModule: "active_tasks", description: "List a stable privacy-bounded snapshot of currently active tasks", audience: "product_backend" }
];
