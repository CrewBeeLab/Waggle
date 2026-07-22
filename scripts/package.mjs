import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

function readOption(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}

function copyIfExists(from, to) {
  if (existsSync(from)) {
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to, { recursive: true });
  }
}

function copyRequired(from, to) {
  if (!existsSync(from)) {
    console.error(`Missing required package input: ${from}`);
    process.exit(1);
  }
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
}

function removePath(path) {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (error) {
    if (process.platform !== "win32" || error?.code !== "EPERM") throw error;
    if (existsSync(path)) {
      let entries;
      try {
        entries = readdirSync(path);
      } catch {
        throw error;
      }
      for (const entry of entries) {
        removePath(join(path, entry));
      }
      try {
        rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch (retryError) {
        if (process.platform !== "win32" || retryError?.code !== "EPERM") throw retryError;
      }
    }
  }
}

function resetDir(path) {
  removePath(path);
  mkdirSync(path, { recursive: true });
}

const channel = readOption("--channel", "development");
const outDir = readOption("--out-dir", join("dist", "packages"));
const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
const bundleName = `waggle-${packageJson.version}-${channel}`;
const bundleDir = join(outDir, bundleName);

if (!existsSync("apps/control-plane/dist/main.js")) {
  console.error("Missing compiled Control Plane. Run `corepack pnpm build:ts` first.");
  process.exit(1);
}
if (!existsSync("dist/waggle.manifest.json")) {
  console.error("Missing dist/waggle.manifest.json. Run `corepack pnpm build` first.");
  process.exit(1);
}

resetDir(bundleDir);

for (const file of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.json", "tsconfig.base.json", "workspace.manifest.json", "PACKAGE-QUICKSTART.zh-CN.md", ".env.example", "Dockerfile", ".dockerignore", "docker-compose.yml"]) copyIfExists(file, join(bundleDir, basename(file)));
for (const dir of ["config", "examples", "scripts"]) copyIfExists(dir, join(bundleDir, dir));
for (const [from, to] of [
  ["docs/package/README.md", "README.md"],
  ["docs/package/README.zh-CN.md", "README.zh-CN.md"],
  ["docs/package/README.md", "docs/README.md"],
  ["docs/package/README.zh-CN.md", "docs/README.zh-CN.md"],
  ["docs/package/waggle-integration-manual.md", "docs/waggle-integration-manual.md"],
  ["docs/package/waggle-integration-manual.zh-CN.md", "docs/waggle-integration-manual.zh-CN.md"],
  ["docs/user-guides/model-configuration.md", "docs/model-configuration.md"],
  ["docs/user-guides/model-configuration.zh-CN.md", "docs/model-configuration.zh-CN.md"],
  ["docs/development/tool-live-acceptance.zh-CN.md", "docs/tool-live-acceptance.zh-CN.md"],
  ["docs/development/resilience-acceptance.zh-CN.md", "docs/resilience-acceptance.zh-CN.md"],
  ["docs/development/governed-evidence-contract.zh-CN.md", "docs/governed-evidence-contract.zh-CN.md"],
  ["docs/development/run-progress-tool-failure-contract.zh-CN.md", "docs/run-progress-tool-failure-contract.zh-CN.md"]
]) copyRequired(from, join(bundleDir, to));
copyIfExists("dist/waggle.manifest.json", join(bundleDir, "dist", "waggle.manifest.json"));
for (const workspace of ["apps/control-plane", "apps/runner", "apps/cli", "apps/dev-console", "packages/protocol", "packages/core", "packages/runtime-pi"]) {
  copyIfExists(join(workspace, "package.json"), join(bundleDir, workspace, "package.json"));
  copyIfExists(join(workspace, "dist"), join(bundleDir, workspace, "dist"));
}

writeFileSync(join(bundleDir, "release-manifest.json"), JSON.stringify({
  name: packageJson.name,
  version: packageJson.version,
  channel,
  createdAt: new Date().toISOString(),
  manual: "docs/README.zh-CN.md",
  quickstart: "PACKAGE-QUICKSTART.zh-CN.md",
  packageDocs: ["README.md", "README.zh-CN.md", "docs/README.md", "docs/README.zh-CN.md", "docs/waggle-integration-manual.md", "docs/waggle-integration-manual.zh-CN.md", "docs/model-configuration.md", "docs/model-configuration.zh-CN.md", "docs/tool-live-acceptance.zh-CN.md", "docs/resilience-acceptance.zh-CN.md", "docs/governed-evidence-contract.zh-CN.md", "docs/run-progress-tool-failure-contract.zh-CN.md"],
  composeProjectName: "crewbeelab-waggle",
  scripts: {
    install: "node scripts/install.mjs --production",
    startLocalSqlite: "node scripts/start.mjs --environment development --profile developer-lite --database sqlite",
    deployComposePostgres: "node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --project-name crewbeelab-waggle --apply",
    restartCompose: "node scripts/restart.mjs --target compose --project-name crewbeelab-waggle"
  },
  start: "node scripts/start.mjs --environment <development|release> --database <sqlite|postgres>",
  deploy: "node scripts/deploy.mjs --environment <development|release> --target <local|compose> --database <sqlite|postgres>"
}, null, 2));

const archivePath = join(outDir, `${bundleName}.tgz`);
const tar = spawnSync("tar", ["-czf", archivePath, "-C", outDir, bundleName], { stdio: "inherit" });
if (tar.status === 0) console.log(`Waggle package created: ${archivePath}`);
else console.log(`Waggle package directory created: ${bundleDir} (tar unavailable or failed)`);
