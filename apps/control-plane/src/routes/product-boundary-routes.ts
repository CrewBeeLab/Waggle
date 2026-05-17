import type { ControlPlaneRoute } from "./route-contract.js";

export const productBoundaryApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/product-boundaries", ownerModule: "product-boundary", description: "List Product Boundary manifests", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/product-boundaries", ownerModule: "product-boundary", description: "Register a Product Boundary manifest", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/product-boundaries/:productId", ownerModule: "product-boundary", description: "Read Product Boundary manifest", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "PATCH", path: "/beeloop/v1/product-boundaries/:productId", ownerModule: "product-boundary", description: "Patch Product Boundary metadata", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/product-boundaries/:productId/validate", ownerModule: "product-boundary", description: "Validate Product Boundary contract", audience: "admin", implementationStatus: "contract_skeleton" }
];
