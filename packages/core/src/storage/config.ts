import type { BeeLoopProfile, StorageDriver } from "@crewbeelab/beeloop-sdk";
import { defaultStorageDriverForProfile, validateStorageProfileSelection } from "./profile.js";

export interface SqliteStorageConfig {
  readonly file: string;
  readonly wal: true;
  readonly busyTimeoutMs: number;
  readonly checkpoint: {
    readonly mode: "passive" | "full" | "restart" | "truncate";
    readonly intervalMs: number;
  };
  readonly singleWriter: true;
}

export interface PostgresStorageConfig {
  readonly urlEnv: "BEELOOP_DATABASE_URL";
  readonly pool: {
    readonly min: number;
    readonly max: number;
  };
  readonly statementTimeoutMs: number;
  readonly idleInTransactionSessionTimeoutMs: number;
}

export interface BeeLoopStorageRuntimeConfig {
  readonly profile: BeeLoopProfile;
  readonly driver: StorageDriver;
  readonly explicitOverride: boolean;
  readonly sqlite?: SqliteStorageConfig;
  readonly postgres?: PostgresStorageConfig;
}

export interface StorageStartupValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

export const storageEnvironmentVariables = {
  profile: "BEELOOP_PROFILE",
  driver: "BEELOOP_STORAGE_DRIVER",
  sqliteFile: "BEELOOP_SQLITE_FILE",
  postgresUrl: "BEELOOP_DATABASE_URL"
} as const;

export const defaultDesktopLocalStorageConfig: BeeLoopStorageRuntimeConfig = {
  profile: "desktop-local",
  driver: "sqlite",
  explicitOverride: false,
  sqlite: {
    file: "~/.crewbeestudio/beeloop.local.db",
    wal: true,
    busyTimeoutMs: 5000,
    checkpoint: {
      mode: "passive",
      intervalMs: 30000
    },
    singleWriter: true
  }
} as const;

export const defaultServerStorageConfig: BeeLoopStorageRuntimeConfig = {
  profile: "server",
  driver: "postgres",
  explicitOverride: false,
  postgres: {
    urlEnv: "BEELOOP_DATABASE_URL",
    pool: {
      min: 2,
      max: 20
    },
    statementTimeoutMs: 30000,
    idleInTransactionSessionTimeoutMs: 30000
  }
} as const;

export function validateStorageRuntimeConfig(config: BeeLoopStorageRuntimeConfig): StorageStartupValidationResult {
  const errors = [...validateStorageProfileSelection({ profile: config.profile, driver: config.driver, explicitOverride: config.explicitOverride })];
  const warnings: string[] = [];
  const defaultDriver = defaultStorageDriverForProfile(config.profile);

  if (config.driver !== defaultDriver && config.explicitOverride === true) {
    warnings.push(`${config.profile} uses non-default storage driver ${config.driver}; capability guarantees follow the selected driver, not the profile default`);
  }

  if (config.driver === "sqlite") {
    if (!config.sqlite) {
      errors.push("sqlite storage config is required when storage driver is sqlite");
    } else if (config.sqlite.singleWriter !== true) {
      errors.push("sqlite storage requires a single-writer LocalStorageService boundary");
    }
  }

  if (config.driver === "postgres" && !config.postgres) {
    errors.push("postgres storage config is required when storage driver is postgres");
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

export const storageStartupValidationPlan = {
  serverProfileRequiresPostgres: true,
  desktopLocalDefaultDriver: "sqlite",
  explicitOverrideRequiredForNonDefaultLocalDriver: true,
  sqliteRequiresSingleWriter: true,
  postgresUrlSource: "BEELOOP_DATABASE_URL",
  implementationStatus: "contract_skeleton"
} as const;
