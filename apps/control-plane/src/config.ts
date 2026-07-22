import type { ModelSelection, WaggleProfile, StorageDriver } from "@crewbeelab/waggle-protocol";
import type { WaggleStorageRuntimeConfig } from "@crewbeelab/waggle-core";
import { defaultDesktopLocalStorageConfig, defaultStorageDriverForProfile, storageEnvironmentVariables } from "@crewbeelab/waggle-core";

export interface ControlPlaneConfig {
  readonly appName: "waggle-control-plane";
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
    readonly acceptanceAdapter?: "local-mock";
    readonly sandboxRunnerImage: "sandbox_runner_image";
    readonly runnerApp: "apps/runner";
  };
  readonly modelGateway: {
    readonly defaultModel: ModelSelection;
    readonly rawProviderKeysAvailableToRunner: false;
    readonly connectionSeedFile?: string;
  };
  readonly callbackDelivery: {
    readonly hmacSecret?: string;
  };
  readonly developerApi: {
    readonly token?: string;
  };
  readonly storage: WaggleStorageRuntimeConfig;
  readonly workspace: {
    readonly parent: string;
  };
  readonly ordinaryUserHarnessUi: "not_exposed";
}

export const defaultControlPlaneConfig: ControlPlaneConfig = {
  appName: "waggle-control-plane",
  framework: "fastify",
  schemaStack: ["zod", "json_schema"],
  http: {
    host: "0.0.0.0",
    port: 8787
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
  modelGateway: {
    defaultModel: {
      providerId: "zai",
      model: "glm-5.2",
      baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
      credentialRef: { kind: "env", ref: "ZAI_API_KEY" },
      thinkingLevel: "medium"
    },
    rawProviderKeysAvailableToRunner: false
  },
  callbackDelivery: {},
  developerApi: {},
  storage: defaultDesktopLocalStorageConfig,
  workspace: {
    parent: ".waggle/workspaces"
  },
  ordinaryUserHarnessUi: "not_exposed"
};

export interface ControlPlaneEnvironment {
  readonly WAGGLE_PROFILE?: string;
  readonly WAGGLE_STORAGE_DRIVER?: string;
  readonly WAGGLE_SQLITE_FILE?: string;
  readonly WAGGLE_DATABASE_URL?: string;
  readonly WAGGLE_HTTP_HOST?: string;
  readonly WAGGLE_HTTP_PORT?: string;
  readonly WAGGLE_MODEL_PROVIDER_ID?: string;
  readonly WAGGLE_MODEL_ID?: string;
  readonly WAGGLE_MODEL_BASE_URL?: string;
  readonly WAGGLE_MODEL_CREDENTIAL_ENV?: string;
  readonly WAGGLE_MODEL_THINKING_LEVEL?: string;
  readonly WAGGLE_DEPLOYMENT_ENV?: string;
  readonly WAGGLE_ACCEPTANCE_RUNTIME_ADAPTER?: string;
  readonly WAGGLE_MODEL_CONNECTION_SEED_FILE?: string;
  readonly WAGGLE_CALLBACK_HMAC_SECRET?: string;
  readonly WAGGLE_DEVELOPER_API_TOKEN?: string;
  readonly WAGGLE_WORKSPACE_PARENT?: string;
}

const supportedWaggleProfiles: readonly WaggleProfile[] = ["desktop-local", "developer-lite", "developer-server", "server"];
const supportedStorageDrivers: readonly StorageDriver[] = ["memory", "sqlite", "postgres"];

function parseProfile(value: string | undefined): WaggleProfile {
  return supportedWaggleProfiles.find((profile) => profile === value) ?? defaultControlPlaneConfig.storage.profile;
}

function parseStorageDriver(value: string | undefined, profile: WaggleProfile): StorageDriver {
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
  const acceptanceAdapter = parseAcceptanceRuntimeAdapter(env.WAGGLE_ACCEPTANCE_RUNTIME_ADAPTER, env.WAGGLE_DEPLOYMENT_ENV, profile);
  const defaultSqliteConfig = defaultDesktopLocalStorageConfig.sqlite;
  if (defaultSqliteConfig === undefined) {
    throw new Error("desktop-local default SQLite config is missing");
  }
  const storage: WaggleStorageRuntimeConfig = driver === "postgres"
    ? {
        profile,
        driver,
        explicitOverride: false,
        postgres: {
          urlEnv: "WAGGLE_DATABASE_URL",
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
        explicitOverride: false,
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
      host: env.WAGGLE_HTTP_HOST ?? defaultControlPlaneConfig.http.host,
      port: parsePort(env.WAGGLE_HTTP_PORT)
    },
    modelGateway: {
      defaultModel: parseDefaultModelSelection(env),
      rawProviderKeysAvailableToRunner: false,
      ...(env.WAGGLE_MODEL_CONNECTION_SEED_FILE === undefined ? {} : { connectionSeedFile: env.WAGGLE_MODEL_CONNECTION_SEED_FILE })
    },
    runtime: {
      ...defaultControlPlaneConfig.runtime,
      ...(acceptanceAdapter === undefined ? {} : { acceptanceAdapter })
    },
    callbackDelivery: env.WAGGLE_CALLBACK_HMAC_SECRET === undefined ? {} : { hmacSecret: env.WAGGLE_CALLBACK_HMAC_SECRET },
    developerApi: env.WAGGLE_DEVELOPER_API_TOKEN === undefined ? {} : { token: env.WAGGLE_DEVELOPER_API_TOKEN },
    workspace: {
      parent: env.WAGGLE_WORKSPACE_PARENT ?? defaultWorkspaceParentFor(profile)
    },
    storage
  };
}

function parseAcceptanceRuntimeAdapter(value: string | undefined, deploymentEnvironment: string | undefined, profile: WaggleProfile): "local-mock" | undefined {
  if (value === undefined || value.trim().length === 0) return undefined;
  if (value !== "local-mock") throw new Error(`Unsupported acceptance runtime adapter: ${value}`);
  if (deploymentEnvironment !== "development" || (profile !== "developer-lite" && profile !== "desktop-local")) {
    throw new Error("The local-mock acceptance runtime is restricted to explicit development developer-lite/desktop-local deployments");
  }
  return value;
}

function defaultWorkspaceParentFor(profile: WaggleProfile): string {
  if (profile === "server" || profile === "developer-server") return "/var/lib/waggle/workspaces";
  if (profile === "developer-lite") return "/waggle/workspaces";
  return defaultControlPlaneConfig.workspace.parent;
}

function parseDefaultModelSelection(env: ControlPlaneEnvironment): ModelSelection {
  const defaults = defaultControlPlaneConfig.modelGateway.defaultModel;
  const credentialRef = env.WAGGLE_MODEL_CREDENTIAL_ENV === undefined ? defaults.credentialRef : { kind: "env" as const, ref: env.WAGGLE_MODEL_CREDENTIAL_ENV };
  return {
    providerId: env.WAGGLE_MODEL_PROVIDER_ID ?? defaults.providerId,
    model: env.WAGGLE_MODEL_ID ?? defaults.model,
    ...((env.WAGGLE_MODEL_BASE_URL ?? defaults.baseUrl) === undefined ? {} : { baseUrl: env.WAGGLE_MODEL_BASE_URL ?? defaults.baseUrl }),
    ...(credentialRef === undefined ? {} : { credentialRef }),
    ...((parseThinkingLevel(env.WAGGLE_MODEL_THINKING_LEVEL) ?? defaults.thinkingLevel) === undefined ? {} : { thinkingLevel: parseThinkingLevel(env.WAGGLE_MODEL_THINKING_LEVEL) ?? defaults.thinkingLevel })
  };
}

function parseThinkingLevel(value: string | undefined): ModelSelection["thinkingLevel"] | undefined {
  return value === "off" || value === "minimal" || value === "low" || value === "medium" || value === "high" || value === "xhigh" ? value : undefined;
}
