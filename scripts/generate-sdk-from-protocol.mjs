import { existsSync } from "node:fs";

const protocolPath = "waggle/packages/protocol";

if (!existsSync(protocolPath)) {
  console.log("Protocol package is not split yet. Existing waggle/packages/sdk remains migration source material.");
  process.exit(0);
}

console.log("TODO: generate @waggle-ai/sdk artifacts from waggle/packages/protocol.");
