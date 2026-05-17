import { BeeLoopV05Modules } from "../packages/core/dist/contracts/index.js";
import { validateAgentPackageManifest } from "../packages/core/dist/registry/package-registry.js";
import { validateToolRegistry } from "../packages/core/dist/registry/tool-registry.js";
import {
  buildManifestPath,
  calculateBuildManifestHashes,
  loadBuildContractSources,
  resolveWorkspaceRoot,
  writeBuildManifest
} from "./build-contract-files.mjs";
import {
  attachBuildManifestHashes,
  createBuildManifest,
  validateBuildContractSources
} from "./build-manifest-contract.mjs";

const rootDir = resolveWorkspaceRoot();
const sources = loadBuildContractSources(rootDir);
const errors = validateBuildContractSources(sources, { validateToolRegistry, validateAgentPackageManifest });

if (errors.length > 0) {
  console.error("BeeLoop build failed contract validation:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

const manifest = attachBuildManifestHashes(createBuildManifest(sources, { modules: BeeLoopV05Modules }), calculateBuildManifestHashes(rootDir));
writeBuildManifest(rootDir, manifest);

console.log(`BeeLoop build passed: ${buildManifestPath}`);
