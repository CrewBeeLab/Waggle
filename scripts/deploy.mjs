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

if (!["sqlite", "postgres"].includes(database)) {
  console.error("--database must be sqlite or postgres");
  process.exit(1);
}
if (!["local", "kubernetes"].includes(target)) {
  console.error("--target must be local or kubernetes");
  process.exit(1);
}

if (target === "local") {
  const command = ["node", "scripts/start.mjs", "--environment", environment, "--profile", profile, "--database", database];
  console.log(`Local deploy ${dryRun ? "plan" : "apply"}: ${command.join(" ")}`);
  if (dryRun) process.exit(0);
  const result = spawnSync(command[0], command.slice(1), { stdio: "inherit", shell: process.platform === "win32" });
  process.exit(result.status ?? 1);
}

const releaseName = readOption("--release", `waggle-${environment}`);
const namespace = readOption("--namespace", `waggle-${environment}`);
const helmArgs = [
  "upgrade", "--install", releaseName, "charts/waggle",
  "--namespace", namespace,
  "--create-namespace",
  "--set", `waggle.deployment.environment=${environment}`,
  "--set", `waggle.deployment.profile=${profile}`,
  "--set", `waggle.storage.driver=${database}`
];
if (dryRun) helmArgs.push("--dry-run");

console.log(`Kubernetes deploy ${dryRun ? "plan" : "apply"}: helm ${helmArgs.join(" ")}`);
if (dryRun) process.exit(0);
const result = spawnSync("helm", helmArgs, { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
