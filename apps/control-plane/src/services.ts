import type { StorageHealth, StorageProfileInfo } from "@crewbeelab/waggle-sdk";
import {
  AgentRunRepositoryService,
  AgentSessionRepositoryService,
  RunEvidenceRepositoryService,
  RunPermissionBoundaryRepositoryService,
  capabilitiesForStorageDriver,
  storageProfileFor,
  validateStorageRuntimeConfig,
  type StorageAdapter
} from "@crewbeelab/waggle-core";
import type { ControlPlaneConfig } from "./config.js";
import { seedControlPlaneContractFixtures } from "./contract-fixture-seeding.js";
import { createControlPlaneStorageAdapter } from "./control-plane-storage-adapter.js";

export interface ControlPlaneServices {
  readonly storage: StorageAdapter;
  readonly sessions: AgentSessionRepositoryService;
  readonly runs: AgentRunRepositoryService;
  readonly runEvidence: RunEvidenceRepositoryService;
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
    runEvidence: new RunEvidenceRepositoryService(storage.repositories),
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
