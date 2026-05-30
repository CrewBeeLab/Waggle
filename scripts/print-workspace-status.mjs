import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const paths = [
  "waggle/package.json",
  "waggle/packages/core/package.json",
  "waggle/packages/sdk/package.json",
  "wagge-ai-sdk/package.json",
  "wagge-ai-sdk/packages/sdk/package.json",
  "AGENTS.md",
  "workspace.manifest.json",
  "compatibility-matrix.md",
];

console.log("Waggle dev workspace status");
for (const path of paths) {
  console.log(`${existsSync(join(root, path)) ? "OK " : "MISS"} ${path}`);
}

if (existsSync(join(root, "workspace.manifest.json"))) {
  const manifest = JSON.parse(readFileSync(join(root, "workspace.manifest.json"), "utf8"));
  console.log(`workspace=${manifest.workspace} layout=${manifest.layoutVersion}`);
}
