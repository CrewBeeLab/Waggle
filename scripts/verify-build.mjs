import {
  buildManifestExists,
  buildManifestPath,
  calculateBuildManifestHashes,
  loadBuildContractSources,
  readBuildManifest,
  resolveWorkspaceRoot
} from "./build-contract-files.mjs";
import {
  verifyBuildManifest
} from "./build-manifest-contract.mjs";

const rootDir = resolveWorkspaceRoot();

if (!buildManifestExists(rootDir)) {
  console.error(`BeeLoop build verification failed: missing ${buildManifestPath}`);
  process.exit(1);
}

const buildManifest = readBuildManifest(rootDir);
const sources = loadBuildContractSources(rootDir);
const errors = verifyBuildManifest(buildManifest, sources, calculateBuildManifestHashes(rootDir));

if (errors.length > 0) {
  console.error("BeeLoop build verification failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log(`BeeLoop build verification passed: ${buildManifestPath}`);
