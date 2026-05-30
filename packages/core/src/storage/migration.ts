import { waggleRepositoryTables } from "./schema.js";
import { waggleMvpPostgresInitialMigrationSql, waggleMvpPostgresRequiredIndexNames } from "./postgres-schema.js";

export interface StorageMigrationContract {
  readonly id: string;
  readonly description: string;
  readonly dialect: "sqlite" | "postgresql";
  readonly sourcePath: string;
  readonly tables: readonly string[];
  readonly requiredIndexes: readonly string[];
  readonly sql: string;
  readonly implementationStatus: "contract_skeleton";
}

export const waggleInitialMigration: StorageMigrationContract = {
  id: "001_waggle_mvp",
  description: "Create Waggle MVP metadata, registry, run, RunPermissionBoundary, trace, and audit tables.",
  dialect: "postgresql",
  sourcePath: "packages/core/src/storage/migrations/001_waggle_mvp.sql",
  tables: waggleRepositoryTables.map((table) => table.name),
  requiredIndexes: waggleMvpPostgresRequiredIndexNames,
  sql: waggleMvpPostgresInitialMigrationSql,
  implementationStatus: "contract_skeleton"
} as const;

export const waggleMvpInitialMigration = waggleInitialMigration;

export const storageMigrationPlan = {
  migrationTool: "adapter_owned_raw_sql_initially",
  laterOptions: ["drizzle", "prisma", "node-pg-migrate"],
  storageProfiles: ["desktop-local", "developer-lite", "developer-server", "server"],
  sqliteMigrationOwner: "sqlite_storage_adapter_single_writer",
  postgresMigrationOwner: "postgres_storage_adapter_advisory_lock",
  requiresRollbackPlanBeforeProduction: true,
  seedSource: "config/*.sample.json",
  implementationStatus: "contract_skeleton"
} as const;
