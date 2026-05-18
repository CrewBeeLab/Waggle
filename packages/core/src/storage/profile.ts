import type { BeeLoopProfile, StorageCapabilities, StorageDriver } from "@crewbeelab/beeloop-sdk";

export type BeeLoopStorageEdition = "local" | "server" | "test";

export interface BeeLoopStorageProfileDefinition {
  readonly profile: BeeLoopProfile;
  readonly defaultDriver: StorageDriver;
  readonly edition: BeeLoopStorageEdition;
  readonly controlPlaneRole: "local_control_plane" | "server_control_plane" | "test_contract";
  readonly capabilities: StorageCapabilities;
  readonly targetScenarios: readonly string[];
  readonly implementationStatus: "contract_skeleton";
}

export interface StorageProfileSelection {
  readonly profile: BeeLoopProfile;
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

export const beeLoopStorageProfiles: readonly BeeLoopStorageProfileDefinition[] = [
  {
    profile: "desktop-local",
    defaultDriver: "sqlite",
    edition: "local",
    controlPlaneRole: "local_control_plane",
    capabilities: sqliteLocalStorageCapabilities,
    targetScenarios: ["desktop_local", "single_user_workbench", "local_worker"],
    implementationStatus: "contract_skeleton"
  },
  {
    profile: "developer-lite",
    defaultDriver: "sqlite",
    edition: "local",
    controlPlaneRole: "local_control_plane",
    capabilities: sqliteLocalStorageCapabilities,
    targetScenarios: ["developer_quickstart", "single_machine_debug"],
    implementationStatus: "contract_skeleton"
  },
  {
    profile: "developer-server",
    defaultDriver: "postgres",
    edition: "server",
    controlPlaneRole: "server_control_plane",
    capabilities: postgresServerStorageCapabilities,
    targetScenarios: ["server_path_development", "multi_worker_testing"],
    implementationStatus: "contract_skeleton"
  },
  {
    profile: "server",
    defaultDriver: "postgres",
    edition: "server",
    controlPlaneRole: "server_control_plane",
    capabilities: postgresServerStorageCapabilities,
    targetScenarios: ["external_product_harness", "private_deployment", "multi_worker_control_plane"],
    implementationStatus: "contract_skeleton"
  }
] as const;

export const storageProfileArchitecturePlan = {
  name: "BeeLoop Storage Profile Architecture",
  localFactLedger: "sqlite",
  serverFactLedger: "postgres",
  sharedContract: "Storage Port / Repository Contract",
  sqliteRole: "Local Control Plane",
  postgresRole: "Server Control Plane",
  equalizedSemantics: ["core_object_model", "api_contract", "agent_package_semantics", "session_run_tool_trace_chain"],
  nonEqualizedCapabilities: ["multi_instance", "distributed_worker_queue", "high_availability", "enterprise_retention"],
  redisPosition: "post_mvp_optional_fanout_cache",
  objectStoragePosition: "post_mvp_artifact_backend",
  implementationStatus: "contract_skeleton"
} as const;

export function storageProfileFor(profile: BeeLoopProfile): BeeLoopStorageProfileDefinition {
  const definition = beeLoopStorageProfiles.find((candidate) => candidate.profile === profile);
  if (!definition) {
    throw new Error(`Unknown BeeLoop storage profile: ${profile}`);
  }
  return definition;
}

export function defaultStorageDriverForProfile(profile: BeeLoopProfile): StorageDriver {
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

  if (input.profile === "server" && input.driver !== "postgres") {
    errors.push("server profile requires PostgreSQL storage");
  }

  if (input.profile === "developer-server" && input.driver !== "postgres") {
    errors.push("developer-server profile requires PostgreSQL storage");
  }

  if ((input.profile === "desktop-local" || input.profile === "developer-lite") && input.driver !== definition.defaultDriver && !explicitOverride) {
    errors.push(`${input.profile} profile is designed for SQLite storage unless explicit override mode is enabled`);
  }

  if (input.driver === "memory" && input.profile !== "developer-lite" && !explicitOverride) {
    errors.push("memory storage is limited to tests, examples, or explicit override mode");
  }

  return errors;
}
