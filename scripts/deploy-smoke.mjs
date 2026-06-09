import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/config.js";
import { createControlPlaneServices } from "../apps/control-plane/dist/services.js";

function readOption(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

const environment = readOption("--environment", "development");
const database = readOption("--database", "sqlite");
const profile = readOption("--profile", environment === "release" ? "server" : "developer-lite");
const tempDir = mkdtempSync(join(tmpdir(), "waggle-deploy-smoke-"));

try {
  const env = {
    ...process.env,
    WAGGLE_PROFILE: profile,
    WAGGLE_STORAGE_DRIVER: database,
    WAGGLE_SQLITE_FILE: readOption("--sqlite-file", join(tempDir, "waggle.sqlite"))
  };
  const databaseUrl = readOption("--database-url", process.env.WAGGLE_DATABASE_URL);
  if (database === "postgres" && databaseUrl !== undefined) env.WAGGLE_DATABASE_URL = databaseUrl;

  const config = loadControlPlaneConfigFromEnv(env);
  const services = await createControlPlaneServices(config);
  try {
    const health = await services.storageHealth();
    if (health.status !== "healthy") throw new Error(`storage health is ${health.status}`);
    console.log(`Deploy smoke passed: env=${environment} profile=${health.profile} database=${health.driver} migration=${health.migrationVersion ?? "none"}`);
  } finally {
    await services.close();
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
