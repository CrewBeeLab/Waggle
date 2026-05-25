import type { BeeLoopProfile, StorageDriver } from "@crewbeelab/beeloop-sdk";
import type { BeeLoopStorageRuntimeConfig } from "@crewbeelab/beeloop-core";
import { defaultDesktopLocalStorageConfig, defaultStorageDriverForProfile, storageEnvironmentVariables } from "@crewbeelab/beeloop-core";

export interface ControlPlaneConfig {
  readonly appName: "beeloop-control-plane";
  readonly framework: "fastify";
  readonly schemaStack: readonly ["zod", "json_schema"];
  readonly http: {
    readonly host: string;
    readonly port: number;
  };
  readonly contractFiles: {
    readonly securityPolicy: "config/security.policy.json";
    readonly toolRegistry: "config/tool-registry.sample.json";
    readonly packageRegistry: "config/package-registry.sample.json";
    readonly productIntegration: "config/product-integration.sample.json";
    readonly workerPools: "config/worker-pools.sample.json";
    readonly sandboxProfiles: "config/sandbox-profiles.sample.json";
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
  framework: "fastify",
  schemaStack: ["zod", "json_schema"],
  http: {
    host: "0.0.0.0",
    port: 8080
  },
  contractFiles: {
    securityPolicy: "config/security.policy.json",
    toolRegistry: "config/tool-registry.sample.json",
    packageRegistry: "config/package-registry.sample.json",
    productIntegration: "config/product-integration.sample.json",
    workerPools: "config/worker-pools.sample.json",
    sandboxProfiles: "config/sandbox-profiles.sample.json"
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

const supportedBeeLoopProfiles: readonly BeeLoopProfile[] = ["desktop-local", "developer-lite", "developer-server", "server"];
const supportedStorageDrivers: readonly StorageDriver[] = ["memory", "sqlite", "postgres"];

function parseProfile(value: string | undefined): BeeLoopProfile {
  return supportedBeeLoopProfiles.find((profile) => profile === value) ?? defaultControlPlaneConfig.storage.profile;
}

function parseStorageDriver(value: string | undefined, profile: BeeLoopProfile): StorageDriver {
  return supportedStorageDrivers.find((driver) => driver === value) ?? defaultStorageDriverForProfile(profile);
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
