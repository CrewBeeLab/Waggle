import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentPackageManifest, ProductIntegrationManifest, ToolDefinition } from "@crewbeelab/beeloop-sdk";
import type { StorageHealth, StorageProfileInfo } from "@crewbeelab/beeloop-sdk";
import {
  AgentRunRepositoryService,
  AgentSessionRepositoryService,
  RunPermissionBoundaryRepositoryService,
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
  readonly runPermissionBoundaries: RunPermissionBoundaryRepositoryService;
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
  await seedConfiguredContractFixtures(config, storage);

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

function createStorageAdapter(config: ControlPlaneConfig): StorageAdapter {
  if (config.storage.driver === "sqlite" && config.storage.sqlite !== undefined) {
    return createSqliteStorageAdapter(config.storage.sqlite);
  }
  if (config.storage.driver === "postgres" && config.storage.postgres !== undefined) {
    return createPostgresStorageAdapter(config.storage.postgres);
  }
  throw new Error(`Unsupported Control Plane storage driver: ${config.storage.driver}`);
}

interface PackageRegistryFixture {
  readonly packages?: readonly {
    readonly manifestPath?: string;
  }[];
}

interface ToolRegistryFixture {
  readonly tools?: readonly ToolDefinition[];
}

function readJsonFile<T>(relativePath: string): T {
  return JSON.parse(readFileSync(join(process.cwd(), relativePath), "utf8")) as T;
}

async function seedConfiguredContractFixtures(config: ControlPlaneConfig, storage: StorageAdapter): Promise<void> {
  const productIntegration = readJsonFile<ProductIntegrationManifest>(config.contractFiles.productIntegration);
  await storage.repositories.productIntegrations.upsert(productIntegration);

  const toolRegistry = readJsonFile<ToolRegistryFixture>(config.contractFiles.toolRegistry);
  for (const tool of toolRegistry.tools ?? []) {
    await storage.repositories.toolDefinitions.upsert(tool);
  }

  const packageRegistry = readJsonFile<PackageRegistryFixture>(config.contractFiles.packageRegistry);
  for (const registeredPackage of packageRegistry.packages ?? []) {
    if (registeredPackage.manifestPath !== undefined) {
      const manifest = readJsonFile<AgentPackageManifest>(registeredPackage.manifestPath);
      await storage.repositories.agentPackages.upsert(manifest);
    }
  }
}
