import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const buildManifestPath = "dist/beeloop-v0.5.manifest.json";

export const buildContractSourcePaths = Object.freeze({
  workspaceManifest: "workspace.manifest.json",
  securityPolicy: "config/security.policy.v0.5.json",
  toolRegistry: "config/tool-registry.sample.v0.5.json",
  packageRegistry: "config/package-registry.sample.v0.5.json",
  productIntegration: "config/product-integration.sample.v0.5.json",
  productBoundary: "config/product-boundary.sample.v0.5.json",
  workerPools: "config/worker-pools.sample.v0.5.json",
  sandboxProfiles: "config/sandbox-profiles.sample.v0.5.json",
  samplePackage: "examples/sample-agent-package/agent.package.json"
});

export function resolveWorkspaceRoot() {
  return dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
}

export function readWorkspaceJson(rootDir, relativePath) {
  return JSON.parse(readFileSync(join(rootDir, relativePath), "utf8"));
}

export function hashWorkspaceFile(rootDir, relativePath) {
  const content = readFileSync(join(rootDir, relativePath));
  return createHash("sha256").update(content).digest("hex");
}

export function loadBuildContractSources(rootDir) {
  return {
    packageJson: readWorkspaceJson(rootDir, "package.json"),
    workspaceManifest: readWorkspaceJson(rootDir, buildContractSourcePaths.workspaceManifest),
    securityPolicy: readWorkspaceJson(rootDir, buildContractSourcePaths.securityPolicy),
    toolRegistry: readWorkspaceJson(rootDir, buildContractSourcePaths.toolRegistry),
    packageRegistry: readWorkspaceJson(rootDir, buildContractSourcePaths.packageRegistry),
    productIntegration: readWorkspaceJson(rootDir, buildContractSourcePaths.productIntegration),
    productBoundary: readWorkspaceJson(rootDir, buildContractSourcePaths.productBoundary),
    workerPools: readWorkspaceJson(rootDir, buildContractSourcePaths.workerPools),
    sandboxProfiles: readWorkspaceJson(rootDir, buildContractSourcePaths.sandboxProfiles),
    samplePackage: readWorkspaceJson(rootDir, buildContractSourcePaths.samplePackage)
  };
}

export function calculateBuildManifestHashes(rootDir) {
  return Object.fromEntries(
    Object.entries(buildContractSourcePaths).map(([hashName, relativePath]) => [hashName, hashWorkspaceFile(rootDir, relativePath)])
  );
}

export function buildManifestExists(rootDir) {
  return existsSync(join(rootDir, buildManifestPath));
}

export function readBuildManifest(rootDir) {
  return readWorkspaceJson(rootDir, buildManifestPath);
}

export function writeBuildManifest(rootDir, buildManifest) {
  const outputPath = join(rootDir, buildManifestPath);
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(buildManifest, null, 2)}\n`);
}
