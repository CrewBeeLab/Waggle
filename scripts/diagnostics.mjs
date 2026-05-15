import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ProtectedToolPatterns } from "../dist/src/contracts.js";
import { validateAgentPackageManifest } from "../dist/src/packageRegistry.js";
import { isProtectedTool, validateToolRegistry } from "../dist/src/toolRegistry.js";

const rootDir = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(rootDir, relativePath), "utf8"));
}

function readText(relativePath) {
  return readFileSync(join(rootDir, relativePath), "utf8");
}

const requiredFiles = [
  "README.md",
  "package.json",
  "workspace.manifest.json",
  "tsconfig.base.json",
  "tsconfig.json",
  "apps/control-plane/package.json",
  "apps/control-plane/tsconfig.json",
  "apps/control-plane/src/index.ts",
  "apps/control-plane/src/routes.ts",
  "apps/dev-console/package.json",
  "apps/dev-console/tsconfig.json",
  "apps/dev-console/src/index.ts",
  "charts/beeloop/Chart.yaml",
  "charts/beeloop/values.yaml",
  "charts/beeloop/templates/runner-job.yaml",
  "charts/beeloop/templates/networkpolicy-sandbox.yaml",
  "docs/product-positioning.md",
  "docs/architecture.md",
  "docs/api-contract.md",
  "docs/saaa-package-contract.md",
  "docs/permission-model.md",
  "docs/sandbox-runtime.md",
  "docs/memory-plane.md",
  "docs/tool-registry.md",
  "docs/pi-adapter.md",
  "docs/deployment.md",
  "docs/data-model.md",
  "docs/observability.md",
  "docs/engineering-framework.md",
  "docs/testing-strategy.md",
  "docs/security-boundaries.md",
  "docs/v0.1-scope.md",
  "docs/planbee-integration.md",
  "examples/planbee-agent-loader/run-request.example.json",
  "examples/sample-agent-package/agent.package.json",
  "config/security.policy.v0.1.json",
  "config/tools.planbee.v0.1.json",
  "scripts/build-contract-files.mjs",
  "scripts/build-manifest-contract.mjs",
  "scripts/typecheck.mjs",
  "scripts/verify-build.mjs",
  "packages/planbee-agent/agent.package.json",
  "packages/planbee-agent/package.json",
  "src/contracts.ts",
  "src/jsonContract.ts",
  "src/toolRegistry.ts",
  "src/packageRegistry.ts",
  "src/capabilityToken.ts",
  "src/permissionGuard.ts",
  "src/index.ts",
  "test/buildManifest.test.mjs",
  "test/permissionGuard.test.mjs",
  "test/framework.test.mjs"
];

const errors = [];
const packageJson = readJson("package.json");

for (const filePath of requiredFiles) {
  if (!existsSync(join(rootDir, filePath))) {
    errors.push(`missing required file: ${filePath}`);
  }
}

for (const forbiddenJavaScriptSource of [
  "src/contracts.js",
  "src/jsonContract.js",
  "src/toolRegistry.js",
  "src/packageRegistry.js",
  "src/capabilityToken.js",
  "src/permissionGuard.js",
  "src/index.js"
]) {
  if (existsSync(join(rootDir, forbiddenJavaScriptSource))) {
    errors.push(`core source must be TypeScript, not JavaScript: ${forbiddenJavaScriptSource}`);
  }
}

for (const scriptName of ["diagnostics", "test", "build", "build:ts", "build:contracts", "verify:build", "typecheck", "check"]) {
  if (typeof packageJson.scripts?.[scriptName] !== "string") {
    errors.push(`package.json must define npm script: ${scriptName}`);
  }
}

if (!Array.isArray(packageJson.workspaces) || !packageJson.workspaces.includes("apps/*") || !packageJson.workspaces.includes("packages/*")) {
  errors.push("package.json must define apps/* and packages/* npm workspaces");
}

if (packageJson.engines?.node !== ">=24.0.0") {
  errors.push("package.json engines.node must target Node.js 24 LTS baseline (>=24.0.0)");
}

if (typeof packageJson.devDependencies?.typescript !== "string") {
  errors.push("package.json must declare TypeScript as the monorepo language baseline");
}

const workspaceManifest = readJson("workspace.manifest.json");
if (workspaceManifest.language !== "TypeScript") {
  errors.push("workspace manifest language must be TypeScript");
}

if (workspaceManifest.apiFramework !== "Fastify") {
  errors.push("workspace manifest API framework must be Fastify");
}

for (const app of workspaceManifest.apps ?? []) {
  if (!existsSync(join(rootDir, app.path, "package.json"))) {
    errors.push(`workspace app missing package.json: ${app.path}`);
  }
  if (!existsSync(join(rootDir, app.path, "tsconfig.json"))) {
    errors.push(`workspace app missing tsconfig.json: ${app.path}`);
  }
}

for (const workspacePackage of workspaceManifest.packages ?? []) {
  if (!existsSync(join(rootDir, workspacePackage.path, "package.json"))) {
    errors.push(`workspace package missing package.json: ${workspacePackage.path}`);
  }
  if (workspacePackage.name !== "planbee-agent") {
    if (!existsSync(join(rootDir, workspacePackage.path, "tsconfig.json"))) {
      errors.push(`workspace package missing tsconfig.json: ${workspacePackage.path}`);
    }
    if (!existsSync(join(rootDir, workspacePackage.path, "src", "index.ts"))) {
      errors.push(`workspace package missing src/index.ts: ${workspacePackage.path}`);
    }
  }
}

const controlPlanePackage = readJson("apps/control-plane/package.json");
if (typeof controlPlanePackage.dependencies?.fastify !== "string") {
  errors.push("control-plane app must declare Fastify dependency");
}
if (typeof controlPlanePackage.dependencies?.zod !== "string") {
  errors.push("control-plane app must declare Zod dependency");
}

const securityPolicy = readJson("config/security.policy.v0.1.json");
if (securityPolicy.defaultDecision !== "deny") {
  errors.push("security policy defaultDecision must be deny");
}

for (const pattern of ProtectedToolPatterns) {
  if (!securityPolicy.protectedToolPatterns?.includes(pattern)) {
    errors.push(`security policy must include protected pattern: ${pattern}`);
  }
}

if (securityPolicy.planbee?.requiresUserConfirmationForBusinessWrites !== true) {
  errors.push("PlanBee business writes must require user confirmation");
}

const runnerJobTemplate = readText("charts/beeloop/templates/runner-job.yaml");
for (const requiredSnippet of [
  "automountServiceAccountToken: false",
  "readOnlyRootFilesystem: true",
  "allowPrivilegeEscalation: false",
  "drop: [\"ALL\"]",
  "type: RuntimeDefault",
  "emptyDir: {}"
]) {
  if (!runnerJobTemplate.includes(requiredSnippet)) {
    errors.push(`runner job template must include: ${requiredSnippet}`);
  }
}

const helmValues = readText("charts/beeloop/values.yaml");
for (const requiredSnippet of [
  "defaultAdapter: pi",
  "disableBuiltinTools: true",
  "disableExtensionDiscovery: true",
  "defaultDecision: deny",
  "requireCapabilityToken: true",
  "requireProposal: true"
]) {
  if (!helmValues.includes(requiredSnippet)) {
    errors.push(`Helm values must include: ${requiredSnippet}`);
  }
}

const piAdapter = readText("packages/runtime-pi/src/index.ts");
if (!piAdapter.includes('noTools: "all"') || !piAdapter.includes("disableExtensionDiscovery: true")) {
  errors.push("PI adapter scaffold must disable built-in tools and extension discovery");
}

const toolRegistry = readJson("config/tools.planbee.v0.1.json");
errors.push(...validateToolRegistry(toolRegistry.tools));

for (const tool of toolRegistry.tools ?? []) {
  if (isProtectedTool(tool.name)) {
    errors.push(`tool registry contains protected tool: ${tool.name}`);
  }
}

const manifest = readJson("packages/planbee-agent/agent.package.json");
errors.push(...validateAgentPackageManifest(manifest, toolRegistry.tools));

if (errors.length > 0) {
  console.error("BeeLoop diagnostics failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exitCode = 1;
} else {
  console.log(`BeeLoop diagnostics passed: ${requiredFiles.length} files, ${workspaceManifest.apps.length} apps, ${workspaceManifest.packages.length} packages, ${toolRegistry.tools.length} tools, ${manifest.modes.length} modes.`);
}
