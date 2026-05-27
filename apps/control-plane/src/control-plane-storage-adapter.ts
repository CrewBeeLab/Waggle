import {
  createPostgresStorageAdapter,
  createSqliteStorageAdapter,
  type StorageAdapter
} from "@crewbeelab/beeloop-core";
import type { ControlPlaneConfig } from "./config.js";

export function createControlPlaneStorageAdapter(config: ControlPlaneConfig): StorageAdapter {
  if (config.storage.driver === "sqlite" && config.storage.sqlite !== undefined) {
    return createSqliteStorageAdapter(config.storage.sqlite);
  }
  if (config.storage.driver === "postgres" && config.storage.postgres !== undefined) {
    return createPostgresStorageAdapter(config.storage.postgres);
  }
  throw new Error(`Unsupported Control Plane storage driver: ${config.storage.driver}`);
}
