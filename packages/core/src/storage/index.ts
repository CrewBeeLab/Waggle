export * from "./migration.js";
export * from "./repositories.js";
export * from "./schema.js";

export type StorageBackend = "postgresql" | "redis" | "object_store";

export interface StorageRepositoryContract {
  readonly id: string;
  readonly backend: StorageBackend;
  readonly ownsBusinessData: false;
  readonly accessFromSandbox: "denied";
  readonly implementationStatus: "contract_skeleton";
}

export const storageRepositoryContracts: readonly StorageRepositoryContract[] = [
  { id: "runs", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "events", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "trace", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "audit", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "memory", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "package_registry", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "product_integration_registry", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "tool_registry", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "permission_snapshots", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "run_queue", backend: "redis", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" },
  { id: "package_bundles", backend: "object_store", ownsBusinessData: false, accessFromSandbox: "denied", implementationStatus: "contract_skeleton" }
];

export const storageBoundaryInvariants = [
  "BeeLoop storage owns harness metadata, traces, audit records, evals, and package registry state",
  "Product Backend owns business entities and deterministic writes",
  "sandbox runner cannot connect directly to PostgreSQL, Redis, or object storage",
  "memory writes enter storage through proposal and approval paths only"
] as const;

export interface RepositoryOperationResult {
  readonly id: string;
  readonly status: "created" | "updated" | "deleted" | "found" | "not_found";
}

export interface RepositoryContract<TEntity = unknown> {
  readonly id: string;
  create(input: TEntity): Promise<RepositoryOperationResult>;
  get(id: string): Promise<TEntity | undefined>;
}

export const repositoryImplementationPlan = {
  coreDependsOnRepositoryInterfaces: true,
  repositoryImplementationOwnsPostgresRedisClients: true,
  testsUseInMemoryRepositories: true,
  controlPlaneWiresRepositoriesByDependencyInjection: true,
  implementationStatus: "contract_skeleton"
} as const;
