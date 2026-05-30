import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const src = join(root, "src");
const failures = [];

function walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    if (entry.isFile() && /\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      const text = readFileSync(full, "utf8");
      if (/waggle[\\/]packages[\\/]core|@crewbeelab\/waggle-core|@earendil-works\/pi-/.test(text)) failures.push(relative(root, full));
    }
  }
}

walk(src);

if (failures.length > 0) {
  console.error("Forbidden SDK imports:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("SDK import boundary passed.");
