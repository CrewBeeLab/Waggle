import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(rootDir, relativePath), "utf8"));
}

const workspaceManifest = readJson("workspace.manifest.json");
const projectConfigPaths = [
  "tsconfig.json",
  ...[...(workspaceManifest.apps ?? []), ...(workspaceManifest.packages ?? [])]
    .map((workspaceItem) => join(workspaceItem.path, "tsconfig.json"))
    .filter((tsconfigPath) => existsSync(join(rootDir, tsconfigPath)))
];

for (const projectConfigPath of projectConfigPaths) {
  const result = spawnSync("tsc", ["-p", projectConfigPath, "--noEmit"], {
    cwd: rootDir,
    shell: true,
    stdio: "inherit"
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log(`BeeLoop typecheck passed: ${projectConfigPaths.length} TypeScript projects.`);
