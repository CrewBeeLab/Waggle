import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const failures = [];

const skipDirs = new Set([".git", "node_modules", "dist", "coverage", ".turbo", ".next"]);
const sourceExts = new Set([".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs", ".cts", ".cjs", ".json"]);

function extname(path) {
  const index = path.lastIndexOf(".");
  return index === -1 ? "" : path.slice(index);
}

function walk(dir, visitor) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!skipDirs.has(entry.name)) walk(full, visitor);
      continue;
    }
    if (entry.isFile() && sourceExts.has(extname(entry.name))) visitor(full);
  }
}

function assertNoPattern(scope, pattern, message) {
  walk(join(root, scope), (file) => {
    const text = readFileSync(file, "utf8");
    if (pattern.test(text)) failures.push(`${message}: ${relative(root, file)}`);
  });
}

assertNoPattern("waggle/packages/core", /@waggle-ai\/sdk/, "Waggle core must not import @waggle-ai/sdk");
assertNoPattern("wagge-ai-sdk/packages/sdk/src", /waggle[\\/]packages[\\/]core|@crewbeelab\/waggle-core/, "SDK must not import Waggle core");
assertNoPattern("wagge-ai-sdk/packages/sdk/src", /@earendil-works\/pi-/, "SDK must not import PI packages");
assertNoPattern("waggle/packages/protocol", /fastify|postgres|redis|kubernetes|@earendil-works\/pi-/i, "Protocol must not import runtime/server/db dependencies");

if (failures.length > 0) {
  console.error("Dependency rule violations:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Dependency rules passed.");
