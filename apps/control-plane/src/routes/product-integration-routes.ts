import type { ControlPlaneRoute } from "./route-contract.js";

export const productIntegrationApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "POST", path: "/beeloop/v1/product-integrations", ownerModule: "product-integration", description: "Register a ProductIntegration manifest", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/product-integrations/:productId", ownerModule: "product-integration", description: "Read ProductIntegration manifest", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "PATCH", path: "/beeloop/v1/product-integrations/:productId", ownerModule: "product-integration", description: "Patch ProductIntegration metadata", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/product-integrations/:productId/tools", ownerModule: "tools", description: "List tools exposed by ProductIntegration", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/product-integrations/:productId/verify", ownerModule: "product-integration", description: "Verify ProductIntegration connectivity contract", audience: "admin", implementationStatus: "contract_skeleton" }
];
