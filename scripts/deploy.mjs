import { spawnSync } from "node:child_process";

function readOption(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

const environment = readOption("--environment", "development");
const target = readOption("--target", "local");
const database = readOption("--database", "sqlite");
const profile = readOption("--profile", environment === "release" ? "server" : "developer-lite");
const apply = process.argv.includes("--apply");
const dryRun = !apply || process.argv.includes("--dry-run");
const composeProjectName = readOption("--project-name", process.env.WAGGLE_COMPOSE_PROJECT_NAME ?? process.env.COMPOSE_PROJECT_NAME ?? "crewbeelab-waggle");

if (!["sqlite", "postgres"].includes(database)) {
  console.error("--database must be sqlite or postgres");
  process.exit(1);
}
if (!["local", "compose"].includes(target)) {
  console.error("--target must be local or compose");
  process.exit(1);
}

if (target === "local") {
  const command = ["node", "scripts/start.mjs", "--environment", environment, "--profile", profile, "--database", database];
  console.log(`Local deploy ${dryRun ? "plan" : "apply"}: ${command.join(" ")}`);
  if (dryRun) process.exit(0);
  const result = spawnSync(command[0], command.slice(1), { stdio: "inherit", shell: process.platform === "win32" });
  process.exit(result.status ?? 1);
}

if (database !== "postgres") {
  console.error("Compose deployments use PostgreSQL. Pass --database postgres.");
  process.exit(1);
}

const composeFile = readOption("--compose-file", "docker-compose.yml");
const composeArgs = ["compose", "--project-name", composeProjectName, "-f", composeFile, "up", "-d", "--build"];
console.log(`Docker Compose deploy ${dryRun ? "plan" : "apply"}: docker ${composeArgs.join(" ")}`);
if (dryRun) process.exit(0);
const result = spawnSync("docker", composeArgs, {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    COMPOSE_PROJECT_NAME: composeProjectName,
    WAGGLE_DEPLOYMENT_ENV: environment,
    WAGGLE_PROFILE: profile,
    WAGGLE_STORAGE_DRIVER: "postgres"
  }
});
process.exit(result.status ?? 1);
