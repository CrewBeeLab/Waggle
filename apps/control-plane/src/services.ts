import type { StorageHealth, StorageProfileInfo } from "@crewbeelab/beeloop-sdk";
import {
  AgentRunRepositoryService,
  AgentSessionRepositoryService,
  capabilitiesForStorageDriver,
  createPostgresStorageAdapter,
  createSqliteStorageAdapter,
  storageProfileFor,
  validateStorageRuntimeConfig,
  type StorageAdapter
} from "@crewbeelab/beeloop-core";
import type { ControlPlaneConfig } from "./config.js";

export interface ControlPlaneServices {
  readonly storage: StorageAdapter;
  readonly sessions: AgentSessionRepositoryService;
  readonly runs: AgentRunRepositoryService;
  storageProfileInfo(): StorageProfileInfo;
  storageHealth(): Promise<StorageHealth>;
  close(): Promise<void>;
}

export async function createControlPlaneServices(config: ControlPlaneConfig): Promise<ControlPlaneServices> {
  const validation = validateStorageRuntimeConfig(config.storage);
  if (!validation.valid) {
    throw new Error(`Invalid BeeLoop storage config: ${validation.errors.join("; ")}`);
  }

  const storage = createStorageAdapter(config);
  await storage.connect();
  await storage.migrate();

  return {
    storage,
    sessions: new AgentSessionRepositoryService(storage.repositories),
    runs: new AgentRunRepositoryService(storage.repositories),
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

function createStorageAdapter(config: ControlPlaneConfig): StorageAdapter {
  if (config.storage.driver === "sqlite" && config.storage.sqlite !== undefined) {
    return createSqliteStorageAdapter(config.storage.sqlite);
  }
  if (config.storage.driver === "postgres" && config.storage.postgres !== undefined) {
    return createPostgresStorageAdapter(config.storage.postgres);
  }
  throw new Error(`Unsupported Control Plane storage driver: ${config.storage.driver}`);
}
