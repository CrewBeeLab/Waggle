import { spawnSync } from "node:child_process";

function readOption(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function run(command, args, env = process.env) {
  console.log([command, ...args].join(" "));
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32", env });
  process.exit(result.status ?? 1);
}

const target = readOption("--target", process.env.WAGGLE_RESTART_TARGET ?? "compose");

if (target === "compose") {
  const composeFile = readOption("--compose-file", "docker-compose.yml");
  const noBuild = hasFlag("--no-build");
  const args = ["compose", "-f", composeFile, "up", "-d"];
  if (!noBuild) args.push("--build");
  run("docker", args, {
    ...process.env,
    WAGGLE_STORAGE_DRIVER: "postgres",
    WAGGLE_DEPLOYMENT_ENV: process.env.WAGGLE_DEPLOYMENT_ENV ?? "release",
    WAGGLE_PROFILE: process.env.WAGGLE_PROFILE ?? "server"
  });
}

if (target === "local") {
  console.log("Local restart uses the foreground Control Plane process. Stop the existing process first, then this command starts it again.");
  const environment = readOption("--environment", process.env.WAGGLE_DEPLOYMENT_ENV ?? "development");
  const profile = readOption("--profile", process.env.WAGGLE_PROFILE ?? (environment === "release" ? "server" : "developer-lite"));
  const database = readOption("--database", process.env.WAGGLE_STORAGE_DRIVER ?? "sqlite");
  const host = readOption("--host", process.env.WAGGLE_HTTP_HOST ?? "0.0.0.0");
  const port = readOption("--port", process.env.WAGGLE_HTTP_PORT ?? "8080");
  const args = ["scripts/start.mjs", "--environment", environment, "--profile", profile, "--database", database, "--host", host, "--port", port];
  const sqliteFile = readOption("--sqlite-file", undefined);
  if (sqliteFile) args.push("--sqlite-file", sqliteFile);
  run(process.execPath, args);
}

console.error("--target must be local or compose");
process.exit(1);
