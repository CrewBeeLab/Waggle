import { beeloopMvpPostgresTables } from "./schema.js";

export interface StorageMigrationContract {
  readonly id: string;
  readonly description: string;
  readonly dialect: "postgresql";
  readonly sourcePath: string;
  readonly tables: readonly string[];
  readonly implementationStatus: "contract_skeleton";
}

export const beeloopMvpInitialMigration: StorageMigrationContract = {
  id: "001_beeloop_v0_5_mvp",
  description: "Create BeeLoop v0.5 MVP metadata, registry, run, permission, trace, and audit tables.",
  dialect: "postgresql",
  sourcePath: "packages/core/src/storage/migrations/001_beeloop_v0_5_mvp.sql",
  tables: beeloopMvpPostgresTables.map((table) => table.name),
  implementationStatus: "contract_skeleton"
} as const;

export const storageMigrationPlan = {
  migrationTool: "raw_sql_initially",
  laterOptions: ["drizzle", "prisma", "node-pg-migrate"],
  requiresRollbackPlanBeforeProduction: true,
  seedSource: "config/*.sample.v0.5.json",
  implementationStatus: "contract_skeleton"
} as const;
