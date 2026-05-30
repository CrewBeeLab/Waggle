import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

function hasScript(packageJsonPath, scriptName) {
  if (!existsSync(packageJsonPath)) return false;
  const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
  return Boolean(packageJson.scripts?.[scriptName]);
}

const steps = [
  ["corepack", ["pnpm", "verify:deps"], ".", true],
  ["corepack", ["pnpm", "--dir", "waggle", "test:contract"], "waggle/package.json", hasScript("waggle/package.json", "test:contract")],
  ["corepack", ["pnpm", "--dir", "wagge-ai-sdk", "test:contract"], "wagge-ai-sdk/package.json", hasScript("wagge-ai-sdk/package.json", "test:contract")],
];

for (const [cmd, args, marker, enabled] of steps) {
  if (marker !== "." && !existsSync(marker)) {
    console.log(`skip ${cmd} ${args.join(" ")} (${marker} missing)`);
    continue;
  }
  if (!enabled) {
    console.log(`skip ${cmd} ${args.join(" ")} (${marker} has no script yet)`);
    continue;
  }
  console.log(`> ${cmd} ${args.join(" ")}`);
  const result = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
