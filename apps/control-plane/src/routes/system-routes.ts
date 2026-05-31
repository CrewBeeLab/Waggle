import type { StorageProfileInfo } from "@crewbeelab/waggle-protocol";
import { defaultServerStorageConfig } from "@crewbeelab/waggle-core";
import { capabilitiesForStorageDriver, storageProfileFor } from "@crewbeelab/waggle-core";
import type { ControlPlaneRoute } from "./route-contract.js";

export const systemApiRoutes: readonly ControlPlaneRoute[] = [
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
