export type BeeLoopProfile = "desktop-local" | "developer-lite" | "developer-server" | "server";

export type StorageDriver = "memory" | "sqlite" | "postgres";

export type StorageCapabilityLevel = 0 | 1 | 2;

export type StorageCoordinationMode = "none" | "local" | "distributed";

export interface StorageCapabilities {
  readonly level: StorageCapabilityLevel;
  readonly supportsDurability: boolean;
  readonly supportsLocalSingleUser: boolean;
  readonly supportsSingleWriterQueue: boolean;
  readonly supportsWorkerLeases: StorageCoordinationMode;
  readonly supportsRunQueue: StorageCoordinationMode;
  readonly supportsOutbox: StorageCoordinationMode;
  readonly supportsMultiProcessWriters: boolean;
  readonly supportsMultiControlPlaneInstances: boolean;
  readonly supportsHighAvailability: boolean;
  readonly supportsAdvancedAuditRetention: boolean;
  readonly supportsTenantIsolation: boolean;
  readonly supportsOnlineBackup: boolean;
}

export interface StorageProfileInfo {
  readonly profile: BeeLoopProfile;
  readonly driver: StorageDriver;
  readonly role: "local_control_plane" | "server_control_plane" | "test_contract";
  readonly capabilities: StorageCapabilities;
}

export interface StorageHealth {
  readonly driver: StorageDriver;
  readonly profile: BeeLoopProfile;
  readonly status: "healthy" | "degraded" | "unavailable";
  readonly migrationVersion?: string;
  readonly details: Record<string, unknown>;
}

export interface StorageMigrationInput {
  readonly targetVersion?: string;
  readonly dryRun?: boolean;
}

export interface StorageMigrationResult {
  readonly driver: StorageDriver;
  readonly profile: BeeLoopProfile;
  readonly fromVersion?: string;
  readonly toVersion: string;
  readonly appliedMigrationIds: readonly string[];
  readonly status: "applied" | "already_current" | "dry_run";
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
