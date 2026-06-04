import type { ControlPlaneRoute } from "./route-contract.js";

export const productIntegrationApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "POST", path: "/waggle/v1/product-integrations", ownerModule: "product-integration", description: "Register a ProductIntegration manifest", audience: "admin", implementationStatus: "implemented" },
  { method: "GET", path: "/waggle/v1/product-integrations", ownerModule: "product-integration", description: "List ProductIntegration manifests", audience: "developer_console", implementationStatus: "implemented" },
  { method: "GET", path: "/waggle/v1/product-integrations/:productId", ownerModule: "product-integration", description: "Read ProductIntegration manifest", audience: "developer_console", implementationStatus: "implemented" },
  { method: "PATCH", path: "/waggle/v1/product-integrations/:productId", ownerModule: "product-integration", description: "Patch ProductIntegration metadata", audience: "admin", implementationStatus: "implemented" },
  { method: "GET", path: "/waggle/v1/product-integrations/:productId/tools", ownerModule: "tools", description: "List tools exposed by ProductIntegration", audience: "developer_console", implementationStatus: "implemented" },
  { method: "POST", path: "/waggle/v1/product-integrations/:productId/verify", ownerModule: "product-integration", description: "Verify ProductIntegration connectivity contract", audience: "admin", implementationStatus: "implemented" },
  { method: "POST", path: "/waggle/v1/product-integrations/:productId/disable", ownerModule: "product-integration", description: "Disable ProductIntegration for new AgentRuns", audience: "admin", implementationStatus: "implemented" }
];
