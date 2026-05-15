import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BeeLoopV01Modules } from "../dist/src/contracts.js";
import { validateAgentPackageManifest } from "../dist/src/packageRegistry.js";
import { validateToolRegistry } from "../dist/src/toolRegistry.js";

const rootDir = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(rootDir, relativePath), "utf8"));
}

function hashFile(relativePath) {
  const content = readFileSync(join(rootDir, relativePath));
  return createHash("sha256").update(content).digest("hex");
}

const packageJson = readJson("package.json");
const workspaceManifest = readJson("workspace.manifest.json");
const securityPolicy = readJson("config/security.policy.v0.1.json");
const toolRegistry = readJson("config/tools.planbee.v0.1.json");
const planbeePackage = readJson("packages/planbee-agent/agent.package.json");

const errors = [
  ...validateToolRegistry(toolRegistry.tools),
  ...validateAgentPackageManifest(planbeePackage, toolRegistry.tools)
];

if (errors.length > 0) {
  console.error("BeeLoop build failed contract validation:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

const manifest = {
  kind: "BeeLoopBuildManifest",
  version: packageJson.version,
  generatedAt: new Date().toISOString(),
  positioning: "Sandboxed, permissioned, auditable Agent Harness for CrewBeeLab products.",
  stack: {
    language: workspaceManifest.language,
    nodeRuntime: workspaceManifest.nodeRuntime,
    apiFramework: workspaceManifest.apiFramework,
    schemaStack: workspaceManifest.schemaStack,
    runtimeAdapters: workspaceManifest.runtimeAdapters,
    deployment: workspaceManifest.deployment,
    observability: workspaceManifest.observability
  },
  workspace: {
    apps: workspaceManifest.apps.map((app) => app.name),
    packages: workspaceManifest.packages.map((workspacePackage) => workspacePackage.name)
  },
  modules: BeeLoopV01Modules,
  package: {
    id: planbeePackage.id,
    version: planbeePackage.version,
    modes: planbeePackage.modes.map((mode) => mode.id)
  },
  tools: {
    product: toolRegistry.product,
    count: toolRegistry.tools.length,
    names: toolRegistry.tools.map((tool) => tool.name)
  },
  policy: {
    defaultDecision: securityPolicy.defaultDecision,
    protectedToolPatterns: securityPolicy.protectedToolPatterns,
    capabilityTokenTtlSeconds: securityPolicy.capabilityToken.ttlSeconds
  },
  hashes: {
    workspaceManifest: hashFile("workspace.manifest.json"),
    securityPolicy: hashFile("config/security.policy.v0.1.json"),
    toolRegistry: hashFile("config/tools.planbee.v0.1.json"),
    planbeePackage: hashFile("packages/planbee-agent/agent.package.json")
  }
};

const distDir = join(rootDir, "dist");
mkdirSync(distDir, { recursive: true });
writeFileSync(join(distDir, "beeloop-v0.1.manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

console.log("BeeLoop build passed: dist/beeloop-v0.1.manifest.json");
