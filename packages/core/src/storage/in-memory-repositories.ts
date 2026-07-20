import type {
  AgentPackageManifest,
  AgentPackageVersion,
  ModelConnection,
  ModelProviderConfig,
  ProductIntegrationRegistryRecord,
  ProviderInstallation,
  ToolDefinition
} from "@crewbeelab/waggle-protocol";
import { createRepositorySetWithFactory } from "./repository-set.js";
import type {
  RegistryRepositories,
  RepositoryOperationResult,
  WaggleMvpRepositories,
  WaggleRepositories,
  WaggleRepository,
  WaggleRepositoryStatus
} from "./repositories.js";

export class InMemoryRepository<TEntity> implements WaggleRepository<TEntity> {
  readonly #records = new Map<string, TEntity>();

  constructor(readonly id: string, readonly keyOf: (entity: TEntity) => string) {}

  async create(input: TEntity): Promise<RepositoryOperationResult> {
    const id = this.keyOf(input);
    if (this.#records.has(id)) {
      return { id, status: "updated" };
    }

    this.#records.set(id, input);
    return { id, status: "created" };
  }

  async upsert(input: TEntity): Promise<RepositoryOperationResult> {
    const id = this.keyOf(input);
    const status: WaggleRepositoryStatus = this.#records.has(id) ? "updated" : "created";
    this.#records.set(id, input);
    return { id, status };
  }

  async get(id: string): Promise<TEntity | undefined> {
    return this.#records.get(id);
  }

  async list(): Promise<readonly TEntity[]> {
    return [...this.#records.values()];
  }
}

export function createInMemoryRegistryRepositories(): RegistryRepositories {
  return {
    productIntegrations: new InMemoryRepository<ProductIntegrationRegistryRecord>("product_integrations", (integration) => integration.productId),
    modelProviderConfigs: new InMemoryRepository<ModelProviderConfig>("model_provider_configs", (provider) => provider.id),
    modelConnections: new InMemoryRepository<ModelConnection>("model_connections", (connection) => connection.id),
    providerInstallations: new InMemoryRepository<ProviderInstallation>("provider_installations", (installation) => installation.id),
    agentPackages: new InMemoryRepository<AgentPackageManifest>("agent_packages", (manifest) => manifest.packageId),
    agentPackageVersions: new InMemoryRepository<AgentPackageVersion>("agent_package_versions", (version) => version.id),
    toolDefinitions: new InMemoryRepository<ToolDefinition>("tool_definitions", (tool) => tool.name)
  };
}

export function createInMemoryWaggleRepositories(): WaggleRepositories {
  return createRepositorySetWithFactory({
    create: (id, keyOf) => new InMemoryRepository(id, keyOf)
  });
}

export function createInMemoryMvpRepositories(): WaggleMvpRepositories {
  return createInMemoryWaggleRepositories();
}
