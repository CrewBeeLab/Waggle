import type { BeeLoopProfile, StorageDriver } from "@crewbeelab/beeloop-sdk";
import type { BeeLoopStorageRuntimeConfig } from "@crewbeelab/beeloop-core";
import { defaultDesktopLocalStorageConfig, defaultStorageDriverForProfile, storageEnvironmentVariables } from "@crewbeelab/beeloop-core";

export interface ControlPlaneConfig {
  readonly appName: "beeloop-control-plane";
  readonly version: "0.5.0";
  readonly framework: "fastify";
  readonly schemaStack: readonly ["zod", "json_schema"];
  readonly http: {
    readonly host: string;
    readonly port: number;
  };
  readonly contractFiles: {
    readonly securityPolicy: "config/security.policy.v0.5.json";
    readonly toolRegistry: "config/tool-registry.sample.v0.5.json";
    readonly packageRegistry: "config/package-registry.sample.v0.5.json";
    readonly productIntegration: "config/product-integration.sample.v0.5.json";
    readonly productBoundary: "config/product-boundary.sample.v0.5.json";
    readonly workerPools: "config/worker-pools.sample.v0.5.json";
    readonly sandboxProfiles: "config/sandbox-profiles.sample.v0.5.json";
  };
  readonly runtime: {
    readonly defaultAdapter: "pi";
    readonly sandboxRunnerImage: "sandbox_runner_image";
    readonly runnerApp: "apps/runner";
  };
  readonly storage: BeeLoopStorageRuntimeConfig;
  readonly ordinaryUserHarnessUi: "not_exposed";
  readonly implementationStatus: "contract_skeleton";
}

export const defaultControlPlaneConfig: ControlPlaneConfig = {
  appName: "beeloop-control-plane",
  version: "0.5.0",
  framework: "fastify",
  schemaStack: ["zod", "json_schema"],
  http: {
    host: "0.0.0.0",
    port: 8080
  },
  contractFiles: {
    securityPolicy: "config/security.policy.v0.5.json",
    toolRegistry: "config/tool-registry.sample.v0.5.json",
    packageRegistry: "config/package-registry.sample.v0.5.json",
    productIntegration: "config/product-integration.sample.v0.5.json",
    productBoundary: "config/product-boundary.sample.v0.5.json",
    workerPools: "config/worker-pools.sample.v0.5.json",
    sandboxProfiles: "config/sandbox-profiles.sample.v0.5.json"
  },
  runtime: {
    defaultAdapter: "pi",
    sandboxRunnerImage: "sandbox_runner_image",
    runnerApp: "apps/runner"
  },
  storage: defaultDesktopLocalStorageConfig,
  ordinaryUserHarnessUi: "not_exposed",
  implementationStatus: "contract_skeleton"
};

export interface ControlPlaneEnvironment {
  readonly BEELOOP_PROFILE?: string;
  readonly BEELOOP_STORAGE_DRIVER?: string;
  readonly BEELOOP_SQLITE_FILE?: string;
  readonly BEELOOP_DATABASE_URL?: string;
  readonly BEELOOP_HTTP_HOST?: string;
  readonly BEELOOP_HTTP_PORT?: string;
}

const beeLoopProfiles: readonly BeeLoopProfile[] = ["desktop-local", "developer-lite", "developer-server", "server"];
const storageDrivers: readonly StorageDriver[] = ["memory", "sqlite", "postgres"];

function parseProfile(value: string | undefined): BeeLoopProfile {
  return beeLoopProfiles.find((profile) => profile === value) ?? defaultControlPlaneConfig.storage.profile;
}

function parseStorageDriver(value: string | undefined, profile: BeeLoopProfile): StorageDriver {
  return storageDrivers.find((driver) => driver === value) ?? defaultStorageDriverForProfile(profile);
}

function parsePort(value: string | undefined): number {
  if (value === undefined) {
    return defaultControlPlaneConfig.http.port;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : defaultControlPlaneConfig.http.port;
}

export function loadControlPlaneConfigFromEnv(env: ControlPlaneEnvironment = process.env): ControlPlaneConfig {
  const profile = parseProfile(env[storageEnvironmentVariables.profile]);
  const driver = parseStorageDriver(env[storageEnvironmentVariables.driver], profile);
  const defaultSqliteConfig = defaultDesktopLocalStorageConfig.sqlite;
  if (defaultSqliteConfig === undefined) {
    throw new Error("desktop-local default SQLite config is missing");
  }
  const storage: BeeLoopStorageRuntimeConfig = driver === "postgres"
    ? {
        profile,
        driver,
        explicitOverride: driver !== defaultStorageDriverForProfile(profile),
        postgres: {
          urlEnv: "BEELOOP_DATABASE_URL",
          pool: {
            min: 2,
            max: 20
          },
          statementTimeoutMs: 30000,
          idleInTransactionSessionTimeoutMs: 30000
        }
      }
    : {
        profile,
        driver,
        explicitOverride: driver !== defaultStorageDriverForProfile(profile),
        sqlite: {
          file: env[storageEnvironmentVariables.sqliteFile] ?? defaultSqliteConfig.file,
          wal: true,
          busyTimeoutMs: 5000,
          checkpoint: {
            mode: "passive",
            intervalMs: 30000
          },
          singleWriter: true
        }
      };

  return {
    ...defaultControlPlaneConfig,
    http: {
      host: env.BEELOOP_HTTP_HOST ?? defaultControlPlaneConfig.http.host,
      port: parsePort(env.BEELOOP_HTTP_PORT)
    },
    storage
  };
}
