import type {
  WaggleProfile,
  StorageCapabilities,
  StorageDriver,
  StorageHealth,
  StorageMigrationInput,
  StorageMigrationResult
} from "@crewbeelab/waggle-protocol";
import type { WaggleRepositories } from "./repositories.js";

export type StorageTransactionIsolation = "default" | "serializable" | "read_committed";

export interface TransactionOptions {
  readonly isolation?: StorageTransactionIsolation;
  readonly readOnly?: boolean;
}

export interface StorageTransaction {
  readonly id: string;
  readonly driver: StorageDriver;
  readonly profile: WaggleProfile;
  readonly readOnly: boolean;
}

export interface StorageAdapter {
  readonly id: string;
  readonly driver: StorageDriver;
  readonly profile: WaggleProfile;
  readonly capabilities: StorageCapabilities;
  readonly repositories: WaggleRepositories;

  connect(): Promise<void>;
  close(): Promise<void>;
  health(): Promise<StorageHealth>;
  migrate(input?: StorageMigrationInput): Promise<StorageMigrationResult>;
  transaction<T>(fn: (tx: StorageTransaction) => Promise<T>, options?: TransactionOptions): Promise<T>;
}

export const storageAdapterContractPlan = {
  contract: "StorageAdapter",
  coreDependency: "Storage Port / Repository Contract",
  supportedDrivers: ["memory", "sqlite", "postgres"],
  adapterOwnership: {
    memory: "contract_tests_and_examples",
    sqlite: "local_control_plane_single_writer",
    postgres: "server_control_plane_distributed_workers"
  },
  coreBusinessModulesMustNotImport: ["better-sqlite3", "sqlite3", "pg", "postgres", "node:sqlite"],
  adapterDriverImports: {
    sqlite: "node:sqlite",
    postgres: "pg"
  },
  runnerWorkerDefaultDbAccess: "denied_use_control_plane_internal_api",
  repositoryContractTests: "same_semantic_suite_runs_against_memory_sqlite_postgres",
  implementationStatus: "driver_scaffold"
} as const;
