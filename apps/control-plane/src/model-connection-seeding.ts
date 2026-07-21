import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ModelCatalog } from "@crewbeelab/waggle-protocol";
import type { StorageAdapter } from "@crewbeelab/waggle-core";
import type { ControlPlaneConfig } from "./config.js";
import { createModelConnectionRecord, parseCreateModelConnectionRequest } from "./model-connection-record.js";

interface ModelConnectionSeedFile {
  readonly modelConnections?: readonly unknown[];
}

export async function seedControlPlaneModelConnections(config: ControlPlaneConfig, storage: StorageAdapter, catalog: ModelCatalog): Promise<void> {
  const file = config.modelGateway.connectionSeedFile;
  if (file === undefined) return;
  const payload = JSON.parse(readFileSync(resolve(process.cwd(), file), "utf8")) as ModelConnectionSeedFile;
  if (!Array.isArray(payload.modelConnections)) throw new Error(`Invalid model Connection seed file: ${file}`);
  for (const value of payload.modelConnections) {
    const request = parseCreateModelConnectionRequest(value);
    if (request?.id === undefined) throw new Error(`Model Connection seed entries require stable ids: ${file}`);
    const existing = await storage.repositories.modelConnections.get(request.id);
    const connection = createModelConnectionRecord({ request, catalog, ...(existing === undefined ? {} : { existing }), preserveExistingStatus: true });
    await storage.repositories.modelConnections.upsert(connection);
  }
}
