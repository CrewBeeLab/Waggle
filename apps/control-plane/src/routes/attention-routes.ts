import type { ControlPlaneRoute } from "./route-contract.js";

export const attentionApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/attention", ownerModule: "attention", description: "Read a resumable privacy-bounded task attention feed", audience: "product_backend" }
];
