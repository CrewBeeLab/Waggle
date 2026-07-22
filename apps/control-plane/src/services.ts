import type { ModelCatalog, StorageHealth, StorageProfileInfo } from "@crewbeelab/waggle-protocol";
import {
  AgentRunRepositoryService,
  AgentPackageRegistryService,
  AgentSessionRepositoryService,
  CallbackDeliveryService,
  InMemoryModelCredentialSecretStore,
  LocalMockRuntimeAdapter,
  LocalRunExecutionService,
  ProjectFileService,
  ProjectArtifactService,
  ProjectService,
  ProductIntegrationRegistryService,
  RunEvidenceRepositoryService,
  RunPermissionBoundaryRepositoryService,
  ToolRegistryService,
  WorkspaceManager,
  capabilitiesForStorageDriver,
  storageProfileFor,
  validateStorageRuntimeConfig,
  type StorageAdapter
} from "@crewbeelab/waggle-core";
import { createEnvironmentPiModelGateway, createPiModelCatalog, PiCoreAdapter } from "@crewbeelab/waggle-runtime-pi";
import type { ControlPlaneConfig } from "./config.js";
import { seedControlPlaneContractFixtures } from "./contract-fixture-seeding.js";
import { seedControlPlaneModelConnections } from "./model-connection-seeding.js";
import { createControlPlaneStorageAdapter } from "./control-plane-storage-adapter.js";

export interface ControlPlaneServices {
  readonly modelCatalog: ModelCatalog;
  readonly storage: StorageAdapter;
  readonly productIntegrations: ProductIntegrationRegistryService;
  readonly projects: ProjectService;
  readonly workspaces: WorkspaceManager;
  readonly projectFiles: ProjectFileService;
  readonly projectArtifacts: ProjectArtifactService;
  readonly agentPackages: AgentPackageRegistryService;
  readonly tools: ToolRegistryService;
  readonly sessions: AgentSessionRepositoryService;
  readonly runs: AgentRunRepositoryService;
  readonly runExecutions: LocalRunExecutionService;
  readonly runEvidence: RunEvidenceRepositoryService;
  readonly runPermissionBoundaries: RunPermissionBoundaryRepositoryService;
  readonly callbackDeliveries: CallbackDeliveryService;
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
  const modelCatalog = createPiModelCatalog();
  await storage.connect();
  await storage.migrate();
  await seedControlPlaneContractFixtures(config, storage);
  await seedControlPlaneModelConnections(config, storage, modelCatalog);
  const modelSecretStore = new InMemoryModelCredentialSecretStore();
  const workspaces = new WorkspaceManager({ repositories: storage.repositories, dataRoot: config.workspace.parent });
  const runtimeAdapter = config.runtime.acceptanceAdapter === "local-mock"
    ? new LocalMockRuntimeAdapter()
    : new PiCoreAdapter({
        toolExecutor: "RuntimeToolExecutor",
        eventSink: "RuntimeEventSink",
        contextPackager: "Waggle Context Packager",
        modelGateway: "Waggle Model Gateway",
        modelGatewayClient: createEnvironmentPiModelGateway({
          secretStoreCredentialResolver: ({ credentialRef }) => modelSecretStore.resolve(credentialRef.ref)
        })
      });
  const runExecutions = new LocalRunExecutionService(storage.repositories, {
    defaultModel: config.modelGateway.defaultModel,
    runtimeAdapter
  });
  await runExecutions.reapExpiredRuns();
  const staleRunSweep = globalThis.setInterval(() => {
    void runExecutions.reapExpiredRuns().catch(() => undefined);
  }, 15_000);
  staleRunSweep.unref?.();

  return {
    modelCatalog,
    storage,
    productIntegrations: new ProductIntegrationRegistryService(storage.repositories),
    projects: new ProjectService({ repositories: storage.repositories, defaultWorkspacePlacement: defaultWorkspacePlacementFor(config) }),
    workspaces,
    projectFiles: new ProjectFileService({ repositories: storage.repositories, workspaceManager: workspaces }),
    projectArtifacts: new ProjectArtifactService({ repositories: storage.repositories }),
    agentPackages: new AgentPackageRegistryService(storage.repositories),
    tools: new ToolRegistryService(storage.repositories),
    sessions: new AgentSessionRepositoryService(storage.repositories),
    runs: new AgentRunRepositoryService(storage.repositories, () => new Date().toISOString(), { defaultModel: config.modelGateway.defaultModel, modelSecretStore }),
    runExecutions,
    runEvidence: new RunEvidenceRepositoryService(storage.repositories),
    runPermissionBoundaries: new RunPermissionBoundaryRepositoryService(storage.repositories),
    callbackDeliveries: new CallbackDeliveryService(storage.repositories, {
      ...(config.callbackDelivery.hmacSecret === undefined ? {} : { hmacSecret: config.callbackDelivery.hmacSecret })
    }),
    storageProfileInfo: () => ({
      profile: config.storage.profile,
      driver: config.storage.driver,
      role: storageProfileFor(config.storage.profile).controlPlaneRole,
      capabilities: capabilitiesForStorageDriver(config.storage.driver)
    }),
    storageHealth: () => storage.health(),
    close: async () => {
      globalThis.clearInterval(staleRunSweep);
      await storage.close();
    }
  };
}

function defaultWorkspacePlacementFor(config: ControlPlaneConfig): "desktop_local" | "docker_managed" | "server_managed" {
  if (process.env.WAGGLE_RUNTIME_PLACEMENT === "docker" || process.env.container === "docker") return "docker_managed";
  if (config.storage.profile === "server" || config.storage.profile === "developer-server") return "server_managed";
  return "desktop_local";
}
