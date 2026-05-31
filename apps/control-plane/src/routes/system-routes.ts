import type { StorageProfileInfo } from "@crewbeelab/waggle-protocol";
import { defaultServerStorageConfig } from "@crewbeelab/waggle-core";
import { capabilitiesForStorageDriver, storageProfileFor } from "@crewbeelab/waggle-core";
import type { ControlPlaneRoute } from "./route-contract.js";

export const systemApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/health", ownerModule: "system", description: "Read Control Plane health", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/compatibility", ownerModule: "protocol", description: "Read Waggle server, protocol, and SDK compatibility metadata", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/protocol", ownerModule: "protocol", description: "Read published protocol artifact metadata and JSON Schemas", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/openapi.json", ownerModule: "protocol", description: "Read OpenAPI document for Control Plane API", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/schemas/:schemaName.json", ownerModule: "protocol", description: "Read one protocol JSON Schema by type name or schema id", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/system/storage", ownerModule: "storage", description: "Read Storage Profile and capability level", audience: "developer_console", implementationStatus: "contract_skeleton" }
];

export const systemStorageCapabilityRoutePlan = {
  route: "/waggle/v1/system/storage",
  reports: ["profile", "driver", "capabilities", "migrationVersion", "queueMode", "outboxMode", "artifactStore"],
  hidesSecrets: true,
  implementationStatus: "contract_skeleton"
} as const;

export const defaultSystemStorageProfileInfo: StorageProfileInfo = {
  profile: defaultServerStorageConfig.profile,
  driver: defaultServerStorageConfig.driver,
  role: storageProfileFor(defaultServerStorageConfig.profile).controlPlaneRole,
  capabilities: capabilitiesForStorageDriver(defaultServerStorageConfig.driver)
};
