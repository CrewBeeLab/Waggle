import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const commands = [
  ["corepack", ["pnpm", "verify:deps"], "."],
  ["corepack", ["pnpm", "--dir", "waggle", "check"], "waggle"],
  ["corepack", ["pnpm", "--dir", "wagge-ai-sdk", "check"], "wagge-ai-sdk"],
];

for (const [cmd, args, requiredPath] of commands) {
  if (requiredPath !== "." && !existsSync(requiredPath)) {
    console.log(`skip ${cmd} ${args.join(" ")} (${requiredPath} missing)`);
    continue;
  }
  console.log(`> ${cmd} ${args.join(" ")}`);
  const result = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
