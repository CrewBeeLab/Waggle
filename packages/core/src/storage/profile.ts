import type { WaggleProfile, StorageCapabilities, StorageDriver } from "@crewbeelab/waggle-protocol";

export type WaggleStorageEdition = "local" | "server" | "test";

export interface WaggleStorageProfileDefinition {
  readonly profile: WaggleProfile;
  readonly defaultDriver: StorageDriver;
  readonly supportedDrivers: readonly StorageDriver[];
  readonly edition: WaggleStorageEdition;
  readonly controlPlaneRole: "local_control_plane" | "server_control_plane" | "test_contract";
  readonly capabilities: StorageCapabilities;
  readonly targetScenarios: readonly string[];
}

export interface StorageProfileSelection {
  readonly profile: WaggleProfile;
  readonly driver: StorageDriver;
  readonly explicitOverride?: boolean;
}

export const memoryStorageCapabilities: StorageCapabilities = {
  level: 0,
  supportsDurability: false,
  supportsLocalSingleUser: true,
  supportsSingleWriterQueue: false,
  supportsWorkerLeases: "none",
  supportsRunQueue: "none",
  supportsOutbox: "none",
  supportsMultiProcessWriters: false,
  supportsMultiControlPlaneInstances: false,
  supportsHighAvailability: false,
  supportsAdvancedAuditRetention: false,
  supportsTenantIsolation: false,
  supportsOnlineBackup: false
} as const;

export const sqliteLocalStorageCapabilities: StorageCapabilities = {
  level: 1,
  supportsDurability: true,
  supportsLocalSingleUser: true,
  supportsSingleWriterQueue: true,
  supportsWorkerLeases: "local",
  supportsRunQueue: "local",
  supportsOutbox: "local",
  supportsMultiProcessWriters: false,
  supportsMultiControlPlaneInstances: false,
  supportsHighAvailability: false,
  supportsAdvancedAuditRetention: false,
  supportsTenantIsolation: false,
  supportsOnlineBackup: false
} as const;

export const postgresServerStorageCapabilities: StorageCapabilities = {
  level: 2,
  supportsDurability: true,
  supportsLocalSingleUser: true,
  supportsSingleWriterQueue: false,
  supportsWorkerLeases: "distributed",
  supportsRunQueue: "distributed",
  supportsOutbox: "distributed",
  supportsMultiProcessWriters: true,
  supportsMultiControlPlaneInstances: true,
  supportsHighAvailability: true,
  supportsAdvancedAuditRetention: true,
  supportsTenantIsolation: true,
  supportsOnlineBackup: true
} as const;

export const waggleStorageProfiles: readonly WaggleStorageProfileDefinition[] = [
  {
    profile: "desktop-local",
    defaultDriver: "sqlite",
    supportedDrivers: ["sqlite", "postgres"],
    edition: "local",
    controlPlaneRole: "local_control_plane",
    capabilities: sqliteLocalStorageCapabilities,
    targetScenarios: ["desktop_local", "single_user_workbench", "local_worker"]
  },
  {
    profile: "developer-lite",
    defaultDriver: "sqlite",
    supportedDrivers: ["sqlite", "postgres"],
    edition: "local",
    controlPlaneRole: "local_control_plane",
    capabilities: sqliteLocalStorageCapabilities,
    targetScenarios: ["developer_quickstart", "single_machine_debug"]
  },
  {
    profile: "developer-server",
    defaultDriver: "sqlite",
    supportedDrivers: ["sqlite", "postgres"],
    edition: "server",
    controlPlaneRole: "server_control_plane",
    capabilities: postgresServerStorageCapabilities,
    targetScenarios: ["server_path_development", "multi_worker_testing"]
  },
  {
    profile: "server",
    defaultDriver: "sqlite",
    supportedDrivers: ["sqlite", "postgres"],
    edition: "server",
    controlPlaneRole: "server_control_plane",
    capabilities: postgresServerStorageCapabilities,
    targetScenarios: ["external_product_harness", "private_deployment", "multi_worker_control_plane"]
  }
] as const;

export const storageProfileArchitecturePlan = {
  name: "Waggle Storage Profile Architecture",
  factLedgerSelection: "WAGGLE_STORAGE_DRIVER selects sqlite or postgres independently from WAGGLE_PROFILE",
  sharedContract: "Storage Port / Repository Contract",
  sqliteRole: "embedded/local or single-node fact ledger for any profile",
  postgresRole: "networked/distributed fact ledger for any profile",
  equalizedSemantics: ["core_object_model", "api_contract", "agent_package_semantics", "session_run_tool_trace_chain"],
  nonEqualizedCapabilities: ["multi_instance", "distributed_worker_queue", "high_availability", "enterprise_retention"],
  redisPosition: "post_mvp_optional_fanout_cache",
  objectStoragePosition: "post_mvp_artifact_backend"
} as const;

export function storageProfileFor(profile: WaggleProfile): WaggleStorageProfileDefinition {
  const definition = waggleStorageProfiles.find((candidate) => candidate.profile === profile);
  if (!definition) {
    throw new Error(`Unknown Waggle storage profile: ${profile}`);
  }
  return definition;
}

export function defaultStorageDriverForProfile(profile: WaggleProfile): StorageDriver {
  return storageProfileFor(profile).defaultDriver;
}

export function capabilitiesForStorageDriver(driver: StorageDriver): StorageCapabilities {
  if (driver === "memory") {
    return memoryStorageCapabilities;
  }
  if (driver === "sqlite") {
    return sqliteLocalStorageCapabilities;
  }
  return postgresServerStorageCapabilities;
}

export function validateStorageProfileSelection(input: StorageProfileSelection): string[] {
  const errors: string[] = [];
  const definition = storageProfileFor(input.profile);
  const explicitOverride = input.explicitOverride === true;

  if (!definition.supportedDrivers.includes(input.driver)) {
    errors.push(`${input.profile} profile does not support ${input.driver} storage`);
  }

  if (input.driver === "memory" && input.profile !== "developer-lite" && !explicitOverride) {
    errors.push("memory storage is limited to tests, examples, or explicit override mode");
  }

  return errors;
}
