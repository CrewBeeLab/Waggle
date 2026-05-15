import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ProtectedToolPatterns } from "../packages/core/dist/contracts/index.js";
import { validateAgentPackageManifest } from "../packages/core/dist/registry/package-registry.js";
import { isProtectedTool, validateToolRegistry } from "../packages/core/dist/registry/tool-registry.js";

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
  "pnpm-workspace.yaml",
  "workspace.manifest.json",
  "tsconfig.base.json",
  "tsconfig.json",
  "apps/control-plane/package.json",
  "apps/control-plane/tsconfig.json",
  "apps/control-plane/src/config.ts",
  "apps/control-plane/src/index.ts",
  "apps/control-plane/src/main.ts",
  "apps/control-plane/src/server.ts",
  "apps/control-plane/src/routes.ts",
  "apps/control-plane/src/plugins/index.ts",
  "apps/control-plane/src/plugins/plugin-contract.ts",
  "apps/control-plane/src/plugins/runtime-adapter-plugin.ts",
  "apps/control-plane/src/plugins/schema-plugin.ts",
  "apps/control-plane/src/plugins/security-policy-plugin.ts",
  "apps/control-plane/src/routes/index.ts",
  "apps/control-plane/src/routes/route-contract.ts",
  "apps/control-plane/src/routes/run-routes.ts",
  "apps/control-plane/src/routes/package-routes.ts",
  "apps/control-plane/src/routes/tool-routes.ts",
  "apps/control-plane/src/routes/memory-routes.ts",
  "apps/control-plane/src/routes/proposal-routes.ts",
  "apps/runner/package.json",
  "apps/runner/tsconfig.json",
  "apps/runner/src/index.ts",
  "apps/runner/src/load-run-envelope.ts",
  "apps/runner/src/main.ts",
  "apps/runner/src/pi-session-runner.ts",
  "apps/runner/src/run-payload-loader.ts",
  "apps/runner/src/run-once.ts",
  "apps/runner/src/runner-config.ts",
  "apps/runner/src/runner-services.ts",
  "apps/runner/src/runner-event-emitter.ts",
  "apps/dev-console/package.json",
  "apps/dev-console/tsconfig.json",
  "apps/dev-console/src/index.ts",
  "charts/beeloop/Chart.yaml",
  "charts/beeloop/values.yaml",
  "charts/beeloop/templates/runner-job.yaml",
  "charts/beeloop/templates/networkpolicy-sandbox.yaml",
  "docs/product-positioning.md",
  "docs/architecture.md",
  "docs/current-implementation.md",
  "docs/api-contract.md",
  "docs/saaa-package-contract.md",
  "docs/permission-model.md",
  "docs/sandbox-runtime.md",
  "docs/memory-plane.md",
  "docs/tool-registry.md",
  "docs/pi-adapter.md",
  "docs/pi-runtime-adapter-integration.md",
  "docs/deployment.md",
  "docs/data-model.md",
  "docs/observability.md",
  "docs/engineering-framework.md",
  "docs/testing-strategy.md",
  "docs/security-boundaries.md",
  "docs/v0.1-scope.md",
  "docs/planbee-integration.md",
  "examples/planbee-agent/agent.package.json",
  "examples/planbee-agent/package.json",
  "examples/planbee-agent-loader/run-request.example.json",
  "examples/sample-agent-package/agent.package.json",
  "config/security.policy.v0.3.json",
  "config/tools.planbee.v0.3.json",
  "config/package-registry.local.json",
  "scripts/diagnostics.mjs",
  "scripts/build.mjs",
  "scripts/build-contract-files.mjs",
  "scripts/build-manifest-contract.mjs",
  "scripts/typecheck.mjs",
  "scripts/verify-build.mjs",
  "packages/sdk/package.json",
  "packages/sdk/tsconfig.json",
  "packages/sdk/src/index.ts",
  "packages/sdk/src/runtime.ts",
  "packages/sdk/src/types/index.ts",
  "packages/sdk/src/client/client-contract.ts",
  "packages/sdk/src/client/index.ts",
  "packages/sdk/src/json-schema/index.ts",
  "packages/sdk/src/schemas/index.ts",
  "packages/sdk/src/schemas/schema-descriptor.ts",
  "packages/sdk/src/schemas/agent-package-schema.ts",
  "packages/sdk/src/schemas/run-schema.ts",
  "packages/sdk/src/schemas/tool-schema.ts",
  "packages/sdk/src/schemas/permission-schema.ts",
  "packages/sdk/src/schemas/memory-schema.ts",
  "packages/sdk/src/schemas/trace-schema.ts",
  "packages/sdk/src/schemas/proposal-schema.ts",
  "packages/core/package.json",
  "packages/core/tsconfig.json",
  "packages/core/src/index.ts",
  "packages/core/src/contracts/index.ts",
  "packages/core/src/context/index.ts",
  "packages/core/src/context/context-packager.ts",
  "packages/core/src/json/json-contract.ts",
  "packages/core/src/registry/tool-registry.ts",
  "packages/core/src/registry/package-registry.ts",
  "packages/core/src/capability/capability-token.ts",
  "packages/core/src/permissions/permission-guard.ts",
  "packages/core/src/runtime/index.ts",
  "packages/core/src/runtime/run-orchestrator.ts",
  "packages/core/src/runtime/runtime-adapter-registry.ts",
  "packages/core/src/runtime/runtime-event-sink.ts",
  "packages/core/src/runtime/runtime-tool-executor.ts",
  "packages/core/src/tools/index.ts",
  "packages/core/src/sandbox/index.ts",
  "packages/core/src/storage/index.ts",
  "packages/core/src/memory/index.ts",
  "packages/core/src/models/index.ts",
  "packages/core/src/events/index.ts",
  "packages/core/src/trace/index.ts",
  "packages/core/src/audit/index.ts",
  "packages/core/src/evals/index.ts",
  "packages/core/src/proposals/index.ts",
  "packages/core/src/release/index.ts",
  "packages/runtime-pi/package.json",
  "packages/runtime-pi/tsconfig.json",
  "packages/runtime-pi/src/index.ts",
  "packages/runtime-pi/src/pi-adapter.ts",
  "packages/runtime-pi/src/pi-error-map.ts",
  "packages/runtime-pi/src/pi-tool-bridge.ts",
  "packages/runtime-pi/src/pi-event-bridge.ts",
  "packages/runtime-pi/src/pi-model-gateway.ts",
  "packages/runtime-pi/src/pi-resource-loader.ts",
  "packages/runtime-pi/src/pi-runtime-adapter.ts",
  "packages/runtime-pi/src/pi-session-manager.ts",
  "packages/runtime-pi/src/pi-session-factory.ts",
  "packages/runtime-pi/src/pi-settings.ts",
  "packages/runtime-pi/src/pi-tool-factory.ts",
  "test/buildManifest.test.mjs",
  "test/permissionGuard.test.mjs",
  "test/piRuntimeAdapter.test.mjs",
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
  "src/index.js",
  "packages/core/src/contracts/index.js",
  "packages/core/src/json/json-contract.js",
  "packages/core/src/registry/tool-registry.js",
  "packages/core/src/registry/package-registry.js",
  "packages/core/src/capability/capability-token.js",
  "packages/core/src/permissions/permission-guard.js"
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

if (workspaceManifest.version !== "0.3.0") {
  errors.push("workspace manifest version must be 0.3.0 for the v0.3 skeleton baseline");
}

if (workspaceManifest.apiFramework !== "Fastify") {
  errors.push("workspace manifest API framework must be Fastify");
}

const workspacePackageNames = (workspaceManifest.packages ?? []).map((workspacePackage) => workspacePackage.name);
if (workspacePackageNames.length !== 3 || !workspacePackageNames.includes("sdk") || !workspacePackageNames.includes("core") || !workspacePackageNames.includes("runtime-pi")) {
  errors.push("workspace packages must stay limited to sdk, core, and runtime-pi at this stage");
}

const appNames = (workspaceManifest.apps ?? []).map((app) => app.name);
if (!appNames.includes("runner")) {
  errors.push("workspace apps must include runner as the sandbox execution boundary");
}

if (workspaceManifest.contractFiles?.securityPolicy !== "config/security.policy.v0.3.json") {
  errors.push("workspace manifest must point at v0.3 security policy");
}

if (workspaceManifest.contractFiles?.toolRegistry !== "config/tools.planbee.v0.3.json") {
  errors.push("workspace manifest must point at v0.3 PlanBee tool registry");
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
  if (!existsSync(join(rootDir, workspacePackage.path, "tsconfig.json"))) {
    errors.push(`workspace package missing tsconfig.json: ${workspacePackage.path}`);
  }
  if (!existsSync(join(rootDir, workspacePackage.path, "src", "index.ts"))) {
    errors.push(`workspace package missing src/index.ts: ${workspacePackage.path}`);
  }
}

for (const retiredPackage of ["runtime", "registry", "tools", "permissions", "sandbox", "memory", "models", "events", "trace", "audit", "evals", "release", "proposals", "planbee-agent"]) {
  if (existsSync(join(rootDir, "packages", retiredPackage, "package.json"))) {
    errors.push(`retired workspace package should be merged into core or examples: packages/${retiredPackage}`);
  }
}

const controlPlanePackage = readJson("apps/control-plane/package.json");
if (typeof controlPlanePackage.dependencies?.fastify !== "string") {
  errors.push("control-plane app must declare Fastify dependency");
}
if (typeof controlPlanePackage.dependencies?.zod !== "string") {
  errors.push("control-plane app must declare Zod dependency");
}

const securityPolicy = readJson("config/security.policy.v0.3.json");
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

const piAdapter = readText("packages/runtime-pi/src/pi-adapter.ts");
if (!piAdapter.includes('toolEnabledNoTools: "builtin"') || !piAdapter.includes('noToolNoTools: "all"') || !piAdapter.includes("disableExtensionDiscovery: true")) {
  errors.push("PI adapter scaffold must encode tool-enabled noTools: builtin, no-tool noTools: all, and disabled extension discovery");
}

const piSessionFactory = readText("packages/runtime-pi/src/pi-session-factory.ts");
if (!piSessionFactory.includes("SessionManager.inMemory") || !piSessionFactory.includes("SettingsManager.inMemory") || !piSessionFactory.includes("customTools")) {
  errors.push("PI session factory scaffold must use in-memory session/settings managers and BeeLoop custom tools");
}

const piResourceLoader = readText("packages/runtime-pi/src/pi-resource-loader.ts");
if (!piResourceLoader.includes("locked_beeloop_resource_loader") || !piResourceLoader.includes("discoversProjectResources: false") || !piResourceLoader.includes("discoversGlobalResources: false")) {
  errors.push("PI resource loader scaffold must deny default project/global resource discovery");
}

if (securityPolicy.runtimeAdapters?.pi?.toolEnabledNoTools !== "builtin" || securityPolicy.runtimeAdapters?.pi?.noToolNoTools !== "all") {
  errors.push("security policy PI adapter config must use noTools builtin for tool-enabled runs and all for no-tool runs");
}

if (securityPolicy.runtimeAdapters?.pi?.useLockedResourceLoader !== true || securityPolicy.runtimeAdapters?.pi?.useInMemorySessionManager !== true || securityPolicy.runtimeAdapters?.pi?.useInMemorySettingsManager !== true) {
  errors.push("security policy PI adapter config must require locked resources and in-memory PI managers");
}

const runnerSource = `${readText("apps/runner/src/index.ts")}\n${readText("apps/runner/src/runner-config.ts")}\n${readText("apps/runner/src/main.ts")}\n${readText("apps/runner/src/load-run-envelope.ts")}\n${readText("apps/runner/src/run-once.ts")}`;
if (!runnerSource.includes("sandbox_runner_image") || !runnerSource.includes("beeloop_tool_proxy") || !runnerSource.includes("beeloop_model_gateway")) {
  errors.push("runner app must encode sandbox runner and Tool Proxy boundaries");
}

if (!runnerSource.includes("BEELOOP_RUN_ENVELOPE_PATH") || !runnerSource.includes("PiRuntimeAdapter")) {
  errors.push("runner app must encode run envelope loading and PI runtime adapter entrypoint seam");
}

const toolRegistry = readJson("config/tools.planbee.v0.3.json");
errors.push(...validateToolRegistry(toolRegistry.tools));

for (const tool of toolRegistry.tools ?? []) {
  if (isProtectedTool(tool.name)) {
    errors.push(`tool registry contains protected tool: ${tool.name}`);
  }
}

const manifest = readJson("examples/planbee-agent/agent.package.json");
errors.push(...validateAgentPackageManifest(manifest, toolRegistry.tools));

const packageRegistry = readJson("config/package-registry.local.json");
const registeredPlanBeePackage = (packageRegistry.packages ?? []).find((registeredPackage) => registeredPackage.id === "planbee-agent");
if (!registeredPlanBeePackage) {
  errors.push("package registry must include planbee-agent example package");
} else if (registeredPlanBeePackage.workspacePackage !== false) {
  errors.push("planbee-agent must remain outside BeeLoop workspace packages");
}

if (errors.length > 0) {
  console.error("BeeLoop diagnostics failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exitCode = 1;
} else {
  console.log(`BeeLoop diagnostics passed: ${requiredFiles.length} files, ${workspaceManifest.apps.length} apps, ${workspaceManifest.packages.length} packages, ${toolRegistry.tools.length} tools, ${manifest.modes.length} modes, ${packageRegistry.packages.length} registered packages.`);
}
