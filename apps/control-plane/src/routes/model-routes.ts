import type { ControlPlaneRoute } from "./route-contract.js";

export const modelApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/model-catalog", ownerModule: "runtime", description: "Read the versioned model catalog exposed by the installed runtime", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/model-connections", ownerModule: "runtime", description: "List reusable model connections", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/model-connections", ownerModule: "runtime", description: "Create or replace a reusable model connection using credential references", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/model-connections/:connectionId", ownerModule: "runtime", description: "Read a reusable model connection", audience: "product_backend" },
  { method: "PATCH", path: "/waggle/v1/model-connections/:connectionId", ownerModule: "runtime", description: "Enable or disable a reusable model connection", audience: "product_backend" }
];
