import type { StorageHealth, StorageProfileInfo } from "@crewbeelab/beeloop-sdk";
import {
  AgentRunRepositoryService,
  AgentSessionRepositoryService,
  RunPermissionBoundaryRepositoryService,
  capabilitiesForStorageDriver,
  storageProfileFor,
  validateStorageRuntimeConfig,
  type StorageAdapter
} from "@crewbeelab/beeloop-core";
import type { ControlPlaneConfig } from "./config.js";
import { seedControlPlaneContractFixtures } from "./contract-fixture-seeding.js";
import { createControlPlaneStorageAdapter } from "./control-plane-storage-adapter.js";

export interface ControlPlaneServices {
  readonly storage: StorageAdapter;
  readonly sessions: AgentSessionRepositoryService;
  readonly runs: AgentRunRepositoryService;
  readonly runPermissionBoundaries: RunPermissionBoundaryRepositoryService;
  storageProfileInfo(): StorageProfileInfo;
  storageHealth(): Promise<StorageHealth>;
  close(): Promise<void>;
}

export async function createControlPlaneServices(config: ControlPlaneConfig): Promise<ControlPlaneServices> {
  const validation = validateStorageRuntimeConfig(config.storage);
  if (!validation.valid) {
    throw new Error(`Invalid Waggle storage config: ${validation.errors.join("; ")}`);
  }

  const storage = createControlPlaneStorageAdapter(config);
  await storage.connect();
  await storage.migrate();
  await seedControlPlaneContractFixtures(config, storage);

  return {
    storage,
    sessions: new AgentSessionRepositoryService(storage.repositories),
    runs: new AgentRunRepositoryService(storage.repositories),
    runPermissionBoundaries: new RunPermissionBoundaryRepositoryService(storage.repositories),
    storageProfileInfo: () => ({
      profile: config.storage.profile,
      driver: config.storage.driver,
      role: storageProfileFor(config.storage.profile).controlPlaneRole,
      capabilities: capabilitiesForStorageDriver(config.storage.driver)
    }),
    storageHealth: () => storage.health(),
    close: () => storage.close()
  };
}
