import { existsSync } from "node:fs";

if (!existsSync("waggle/packages/protocol")) {
  console.log("Protocol package is not split yet; no protocol diff available.");
  process.exit(0);
}

console.log("TODO: compare protocol artifacts against SDK generated artifacts.");
