import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentPackageManifest, ProductIntegrationManifest, ToolDefinition } from "@crewbeelab/waggle-protocol";
import { createAgentPackageVersionRecord, createProductIntegrationRegistryRecord, type StorageAdapter } from "@crewbeelab/waggle-core";
import type { ControlPlaneConfig } from "./config.js";

interface PackageRegistryFixture {
  readonly packages?: readonly {
    readonly manifestPath?: string;
  }[];
}

interface ToolRegistryFixture {
  readonly tools?: readonly ToolDefinition[];
}

function readContractJsonFile<T>(relativePath: string): T {
  return JSON.parse(readFileSync(join(process.cwd(), relativePath), "utf8")) as T;
}

export async function seedControlPlaneContractFixtures(config: ControlPlaneConfig, storage: StorageAdapter): Promise<void> {
  const productIntegration = readContractJsonFile<ProductIntegrationManifest>(config.contractFiles.productIntegration);
  await storage.repositories.productIntegrations.upsert(createProductIntegrationRegistryRecord(productIntegration, {
    timestamp: new Date().toISOString(),
    actor: "contract_fixture_seeding",
    status: "registered",
    reason: "registered"
  }));

  const toolRegistry = readContractJsonFile<ToolRegistryFixture>(config.contractFiles.toolRegistry);
  for (const tool of toolRegistry.tools ?? []) {
    await storage.repositories.toolDefinitions.upsert(tool);
  }

  const packageRegistry = readContractJsonFile<PackageRegistryFixture>(config.contractFiles.packageRegistry);
  for (const registeredPackage of packageRegistry.packages ?? []) {
    if (registeredPackage.manifestPath !== undefined) {
      const manifest = readContractJsonFile<AgentPackageManifest>(registeredPackage.manifestPath);
      await storage.repositories.agentPackages.upsert(manifest);
      await storage.repositories.agentPackageVersions.upsert(createAgentPackageVersionRecord(manifest, {
        status: "draft",
        createdAt: new Date().toISOString(),
        createdBy: "system"
      }));
    }
  }
}
