export * from "./adapter.js";
export * from "./adapters/local-write-queue.js";
export * from "./adapters/mvp-repository-keys.js";
export * from "./adapters/postgres/postgres-storage-adapter.js";
export * from "./adapters/sqlite/sqlite-storage-adapter.js";
export * from "./config.js";
export * from "./migration.js";
export * from "./postgres-schema.js";
export * from "./profile.js";
export * from "./repository-set.js";
export * from "./repositories.js";
export * from "./schema.js";

import type { RepositoryOperationResult } from "./repositories.js";

export type StorageBackend = "sqlite" | "postgresql" | "redis" | "object_store";

export interface StorageRepositoryContract {
  readonly id: string;
  readonly backend: StorageBackend;
  readonly ownsBusinessData: false;
  readonly accessFromSandbox: "denied";
}

export const storageRepositoryContracts: readonly StorageRepositoryContract[] = [
  { id: "runs", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "events", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "trace", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "audit", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "memory", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "package_registry", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "product_integration_registry", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "tool_registry", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "run_permission_boundaries", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "idempotency_keys", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "run_queue", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "worker_leases", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "worker_heartbeats", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "outbox_events", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "callback_deliveries", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "retention_records", backend: "postgresql", ownsBusinessData: false, accessFromSandbox: "denied" },
  { id: "package_bundles", backend: "object_store", ownsBusinessData: false, accessFromSandbox: "denied" }
];

export const storageBoundaryInvariants = [
  "Waggle storage owns harness metadata, traces, audit records, evals, and package registry state",
  "Product Backend owns business entities and deterministic writes",
  "sandbox runner cannot connect directly to PostgreSQL, Redis, or object storage",
  "desktop-local and developer-lite use SQLite as Local Control Plane storage through a single-writer boundary",
  "server and developer-server use PostgreSQL as Server Control Plane storage for distributed worker coordination",
  "memory writes enter storage through proposal and approval paths only"
] as const;

export interface RepositoryContract<TEntity = unknown> {
  readonly id: string;
  create(input: TEntity): Promise<RepositoryOperationResult>;
  get(id: string): Promise<TEntity | undefined>;
}

export const repositoryImplementationPlan = {
  coreDependsOnRepositoryInterfaces: true,
  repositoryImplementationOwnsSqlitePostgresRedisClients: true,
  testsUseInMemoryRepositories: true,
  controlPlaneWiresRepositoriesByDependencyInjection: true,
  storageProfileArchitecture: "sqlite_local_postgres_server"
} as const;
