import { beeloopRepositoryTables } from "./schema.js";

export interface StorageMigrationContract {
  readonly id: string;
  readonly description: string;
  readonly dialect: "sqlite" | "postgresql";
  readonly sourcePath: string;
  readonly tables: readonly string[];
  readonly implementationStatus: "contract_skeleton";
}

export const beeloopInitialMigration: StorageMigrationContract = {
  id: "001_beeloop_mvp",
  description: "Create BeeLoop MVP metadata, registry, run, RunPermissionBoundary, trace, and audit tables.",
  dialect: "postgresql",
  sourcePath: "packages/core/src/storage/migrations/001_beeloop_mvp.sql",
  tables: beeloopRepositoryTables.map((table) => table.name),
  implementationStatus: "contract_skeleton"
} as const;

export const beeloopMvpInitialMigration = beeloopInitialMigration;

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
