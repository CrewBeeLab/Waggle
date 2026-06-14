import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

function readOption(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

const environment = readOption("--environment", process.env.WAGGLE_DEPLOYMENT_ENV ?? "development");
const database = readOption("--database", process.env.WAGGLE_STORAGE_DRIVER ?? "sqlite");
const profile = readOption("--profile", process.env.WAGGLE_PROFILE ?? (environment === "release" ? "server" : "developer-lite"));
const sqliteFile = readOption("--sqlite-file", process.env.WAGGLE_SQLITE_FILE ?? join(".waggle", "state", environment, "waggle.sqlite"));
const host = readOption("--host", process.env.WAGGLE_HTTP_HOST ?? "0.0.0.0");
const port = readOption("--port", process.env.WAGGLE_HTTP_PORT ?? "8787");
const entrypoint = fileURLToPath(new URL("../apps/control-plane/dist/main.js", import.meta.url));

if (!existsSync(entrypoint)) {
  console.error("Missing apps/control-plane/dist/main.js. Run `corepack pnpm build:ts` first.");
  process.exit(1);
}

if (database !== "sqlite" && database !== "postgres") {
  console.error("--database must be sqlite or postgres");
  process.exit(1);
}

const env = {
  ...process.env,
  WAGGLE_DEPLOYMENT_ENV: environment,
  WAGGLE_PROFILE: profile,
  WAGGLE_STORAGE_DRIVER: database,
  WAGGLE_HTTP_HOST: host,
  WAGGLE_HTTP_PORT: port
};

if (database === "sqlite") {
  mkdirSync(dirname(sqliteFile), { recursive: true });
  env.WAGGLE_SQLITE_FILE = sqliteFile;
} else if (!env.WAGGLE_DATABASE_URL) {
  console.error("PostgreSQL startup requires WAGGLE_DATABASE_URL.");
  process.exit(1);
}

console.log(`Starting Waggle Control Plane: env=${environment} profile=${profile} database=${database} port=${port}`);
const result = spawnSync(process.execPath, [entrypoint], { stdio: "inherit", env });
process.exit(result.status ?? 1);
