import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const production = args.has("--production");
const frozen = !args.has("--no-frozen-lockfile");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

const command = ["corepack", "pnpm", "install"];
if (frozen) command.push("--frozen-lockfile");
if (production) command.push("--prod");

console.log(`Waggle install plan: ${packageJson.name}@${packageJson.version}`);
console.log(`packageManager=${packageJson.packageManager}`);
console.log(command.join(" "));

if (dryRun) process.exit(0);

const result = spawnSync(command[0], command.slice(1), { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
