import type { ControlPlaneRoute } from "./route-contract.js";

export const productIntegrationApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "POST", path: "/waggle/v1/providers/bundles", ownerModule: "providers", description: "Register a ProviderBundle manifest", audience: "admin" },
  { method: "GET", path: "/waggle/v1/providers/bundles", ownerModule: "providers", description: "List ProviderBundle manifests", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/providers/bundles/:providerId", ownerModule: "providers", description: "Read ProviderBundle manifest", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/providers/installations", ownerModule: "providers", description: "Create a ProviderInstallation for an external system or tenant", audience: "admin" },
  { method: "GET", path: "/waggle/v1/providers/installations", ownerModule: "providers", description: "List ProviderInstallation records", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/providers/installations/:installationId", ownerModule: "providers", description: "Read a ProviderInstallation record", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/providers/installations/:installationId/verify", ownerModule: "providers", description: "Verify ProviderInstallation metadata and mark it active", audience: "admin" },
  { method: "POST", path: "/waggle/v1/providers/installations/:installationId/suspend", ownerModule: "providers", description: "Suspend a ProviderInstallation", audience: "admin" },
  { method: "POST", path: "/waggle/v1/providers/installations/:installationId/deprecate", ownerModule: "providers", description: "Deprecate a ProviderInstallation", audience: "admin" },
  { method: "POST", path: "/waggle/v1/provider-availability", ownerModule: "providers", description: "Declare where a ProviderInstallation may be considered by ProviderResolver", audience: "admin" },
  { method: "GET", path: "/waggle/v1/provider-availability", ownerModule: "providers", description: "List ProviderAvailability candidate scopes", audience: "developer_console" },
  { method: "PATCH", path: "/waggle/v1/provider-availability/:availabilityId", ownerModule: "providers", description: "Patch ProviderAvailability candidate scope", audience: "admin" },
  { method: "POST", path: "/waggle/v1/provider-availability/:availabilityId/disable", ownerModule: "providers", description: "Disable ProviderAvailability candidate scope", audience: "admin" },
  { method: "GET", path: "/waggle/v1/providers/:providerId/tools", ownerModule: "providers", description: "List schema-governed tools exposed by a ProviderBundle", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/providers/:providerId/contexts", ownerModule: "providers", description: "List controlled context projections exposed by a ProviderBundle", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/contexts/validate", ownerModule: "providers", description: "Validate ContextDefinition contracts", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/product-integrations", ownerModule: "product-integration", description: "Register a ProductIntegration manifest", audience: "admin" },
  { method: "GET", path: "/waggle/v1/product-integrations", ownerModule: "product-integration", description: "List ProductIntegration manifests", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/product-integrations/:productId", ownerModule: "product-integration", description: "Read ProductIntegration manifest", audience: "developer_console" },
  { method: "PATCH", path: "/waggle/v1/product-integrations/:productId", ownerModule: "product-integration", description: "Patch ProductIntegration metadata", audience: "admin" },
  { method: "GET", path: "/waggle/v1/product-integrations/:productId/tools", ownerModule: "tools", description: "List tools exposed by ProductIntegration", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/product-integrations/:productId/verify", ownerModule: "product-integration", description: "Verify ProductIntegration connectivity contract", audience: "admin" },
  { method: "POST", path: "/waggle/v1/product-integrations/:productId/disable", ownerModule: "product-integration", description: "Disable ProductIntegration for new AgentRuns", audience: "admin" }
];
