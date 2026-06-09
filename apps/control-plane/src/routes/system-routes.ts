import type { StorageProfileInfo } from "@crewbeelab/waggle-protocol";
import { defaultDesktopLocalStorageConfig } from "@crewbeelab/waggle-core";
import { capabilitiesForStorageDriver, storageProfileFor } from "@crewbeelab/waggle-core";
import type { ControlPlaneRoute } from "./route-contract.js";

export const systemApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/client/bootstrap", ownerModule: "client", description: "Read Client Surface bootstrap metadata and supported client capabilities", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/client/compatibility", ownerModule: "client", description: "Read Client Surface compatibility, runtime, storage, and streaming status", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/doctor", ownerModule: "client", description: "Read aggregated Control Plane doctor diagnostics for SDK, CLI, and Desktop clients", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/compatibility", ownerModule: "protocol", description: "Read Waggle server, protocol, and SDK compatibility metadata", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/protocol", ownerModule: "protocol", description: "Read published protocol artifact metadata and JSON Schemas", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/openapi.json", ownerModule: "protocol", description: "Read OpenAPI document for Control Plane API", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/schemas/:schemaName.json", ownerModule: "protocol", description: "Read one protocol JSON Schema by type name or schema id", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/system/storage", ownerModule: "storage", description: "Read Storage Profile and capability level", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/callback-deliveries", ownerModule: "events", description: "List durable outbox events and callback delivery state", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/callback-deliveries/deliver-next", ownerModule: "events", description: "Deliver the next pending callback with retry and dead-letter semantics", audience: "developer_console" }
];

export const systemStorageCapabilityRoutePlan = {
  route: "/waggle/v1/system/storage",
  reports: ["profile", "driver", "capabilities", "migrationVersion", "queueMode", "outboxMode", "artifactStore"],
  hidesSecrets: true
} as const;

export const defaultSystemStorageProfileInfo: StorageProfileInfo = {
  profile: defaultDesktopLocalStorageConfig.profile,
  driver: defaultDesktopLocalStorageConfig.driver,
  role: storageProfileFor(defaultDesktopLocalStorageConfig.profile).controlPlaneRole,
  capabilities: capabilitiesForStorageDriver(defaultDesktopLocalStorageConfig.driver)
};
