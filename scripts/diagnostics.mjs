import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ProtectedToolPatterns } from "../packages/core/dist/contracts/index.js";
import { validateAgentPackageManifest } from "../packages/core/dist/registry/package-registry.js";
import { validateProductIntegrationManifest, validateToolRegistryAgainstProductIntegration } from "../packages/core/dist/product-integration/index.js";
import { isGovernedBuiltinShellToolDefinition, isProtectedTool, validateToolRegistry } from "../packages/core/dist/registry/tool-registry.js";

const rootDir = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(rootDir, relativePath), "utf8"));
}

function readText(relativePath) {
  return readFileSync(join(rootDir, relativePath), "utf8").replace(/\r\n/g, "\n");
}

const requiredFiles = [
  "README.md",
  ".env.example",
  "package.json",
  "pnpm-workspace.yaml",
  "workspace.manifest.json",
  "Dockerfile",
  ".dockerignore",
  "docker-compose.yml",
  "tsconfig.base.json",
  "tsconfig.json",
  "apps/control-plane/package.json",
  "apps/control-plane/tsconfig.json",
  "apps/control-plane/src/config.ts",
  "apps/control-plane/src/index.ts",
  "apps/control-plane/src/main.ts",
  "apps/control-plane/src/server.ts",
  "apps/control-plane/src/services.ts",
  "apps/control-plane/src/model-connection-record.ts",
  "apps/control-plane/src/model-connection-seeding.ts",
  "apps/control-plane/src/control-plane-storage-adapter.ts",
  "apps/control-plane/src/contract-fixture-seeding.ts",
  "apps/control-plane/src/http-routes.ts",
  "apps/control-plane/src/http/agent-package-http-routes.ts",
  "apps/control-plane/src/http/agent-run-http-routes.ts",
  "apps/control-plane/src/http/agent-session-http-routes.ts",
  "apps/control-plane/src/http/product-integration-http-routes.ts",
  "apps/control-plane/src/http/system-http-routes.ts",
  "apps/control-plane/src/http/tool-http-routes.ts",
  "apps/control-plane/src/request-parsers.ts",
  "apps/control-plane/src/routes.ts",
  "apps/control-plane/src/plugins/index.ts",
  "apps/control-plane/src/plugins/auth-plugin.ts",
  "apps/control-plane/src/plugins/db-plugin.ts",
  "apps/control-plane/src/plugins/error-plugin.ts",
  "apps/control-plane/src/plugins/openapi-plugin.ts",
  "apps/control-plane/src/plugins/otel-plugin.ts",
  "apps/control-plane/src/plugins/plugin-contract.ts",
  "apps/control-plane/src/plugins/redis-plugin.ts",
  "apps/control-plane/src/plugins/runtime-adapter-plugin.ts",
  "apps/control-plane/src/plugins/schema-plugin.ts",
  "apps/control-plane/src/plugins/security-policy-plugin.ts",
  "apps/control-plane/src/routes/index.ts",
  "apps/control-plane/src/routes/dev-routes.ts",
  "apps/control-plane/src/routes/health-routes.ts",
  "apps/control-plane/src/routes/route-contract.ts",
  "apps/control-plane/src/routes/run-routes.ts",
  "apps/control-plane/src/routes/package-routes.ts",
  "apps/control-plane/src/routes/product-integration-routes.ts",
  "apps/control-plane/src/routes/project-routes.ts",
  "apps/control-plane/src/routes/session-routes.ts",
  "apps/control-plane/src/routes/system-routes.ts",
  "apps/control-plane/src/routes/tool-routes.ts",
  "apps/control-plane/src/routes/worker-routes.ts",
  "apps/control-plane/src/routes/memory-routes.ts",
  "apps/control-plane/src/routes/proposal-routes.ts",
  "apps/control-plane/src/routes/release-routes.ts",
  "apps/control-plane/src/routes/trace-routes.ts",
  "apps/runner/package.json",
  "apps/runner/tsconfig.json",
  "apps/runner/src/index.ts",
  "apps/runner/src/load-run-envelope.ts",
  "apps/runner/src/main.ts",
  "apps/runner/src/emit-run-event.ts",
  "apps/runner/src/pi-session-runner.ts",
  "apps/runner/src/run-pi-core.ts",
  "apps/runner/src/run-pi-coding-sdk.ts",
  "apps/runner/src/run-payload-loader.ts",
  "apps/runner/src/run-once.ts",
  "apps/runner/src/runner-config.ts",
  "apps/runner/src/runner-services.ts",
  "apps/runner/src/runner-event-emitter.ts",
  "apps/runner/src/shutdown.ts",
  "apps/dev-console/package.json",
  "apps/dev-console/tsconfig.json",
  "apps/dev-console/src/index.ts",
  "docs/README.md",
  "docs/development/README.md",
  "docs/development/architecture.md",
  "docs/development/current-implementation.md",
  "docs/development/api-contract.md",
  "docs/development/permission-model.md",
  "docs/development/sandbox-runtime.md",
  "docs/development/memory-plane.md",
  "docs/development/tool-registry.md",
  "docs/development/pi-adapter.md",
  "docs/development/pi-runtime-adapter-integration.md",
  "docs/development/data-model.md",
  "docs/development/storage-profile-architecture.md",
  "docs/development/observability.md",
  "docs/development/engineering-framework.md",
  "docs/development/testing-strategy.md",
  "docs/development/control-plane-mvp-plan.md",
  "docs/user-guides/README.md",
  "docs/user-guides/build-deploy-operate.md",
  "docs/user-guides/cicd.md",
  "docs/user-guides/model-configuration.md",
  "examples/sample-agent-package/agent.package.json",
  "examples/sample-product-integration/README.md",
  "examples/product-tool-provider-template/README.md",
  "examples/mock-product-callback/README.md",
  "examples/mock-runtime-agent/README.md",
  "examples/sample-agent-package/agent.package.json",
  "config/security.policy.json",
  "config/model-connections.development.json",
  "config/tool-registry.sample.json",
  "config/package-registry.sample.json",
  "config/product-integration.sample.json",
  "config/worker-pools.sample.json",
  "config/sandbox-profiles.sample.json",
  "scripts/diagnostics.mjs",
  "scripts/build.mjs",
  "scripts/build-contract-files.mjs",
  "scripts/build-manifest-contract.mjs",
  "scripts/deploy.mjs",
  "scripts/deploy-smoke.mjs",
  "scripts/install.mjs",
  "scripts/model-endpoint-smoke.mjs",
  "scripts/package.mjs",
  "scripts/start.mjs",
  "scripts/typecheck.mjs",
  "scripts/verify-build.mjs",
  "packages/protocol/package.json",
  "packages/protocol/tsconfig.json",
  "packages/protocol/src/index.ts",
  "packages/protocol/src/release.ts",
  "packages/protocol/src/runtime.ts",
  "packages/protocol/src/explain.ts",
  "packages/protocol/src/storage.ts",
  "packages/protocol/src/session.ts",
  "packages/protocol/src/sandbox-profile.ts",
  "packages/protocol/src/product-integration.ts",
  "packages/protocol/src/product-positioning.ts",
  "packages/protocol/src/worker.ts",
  "packages/protocol/src/types/index.ts",
  "packages/protocol/src/agent-package-author-source.ts",
  "packages/protocol/src/client/client-contract.ts",
  "packages/protocol/src/client/index.ts",
  "packages/protocol/src/json-schema/index.ts",
  "packages/protocol/src/schemas/index.ts",
  "packages/protocol/src/schemas/schema-descriptor.ts",
  "packages/protocol/src/schemas/agent-package-schema.ts",
  "packages/protocol/src/schemas/run-permission-boundary-schema.ts",
  "packages/protocol/src/schemas/run-schema.ts",
  "packages/protocol/src/schemas/tool-schema.ts",
  "packages/protocol/src/schemas/permission-schema.ts",
  "packages/protocol/src/schemas/product-integration-schema.ts",
  "packages/protocol/src/schemas/session-schema.ts",
  "packages/protocol/src/schemas/sandbox-profile-schema.ts",
  "packages/protocol/src/schemas/worker-pool-schema.ts",
  "packages/protocol/src/schemas/memory-schema.ts",
  "packages/protocol/src/schemas/trace-schema.ts",
  "packages/protocol/src/schemas/proposal-schema.ts",
  "packages/protocol/src/schemas/release-schema.ts",
  "packages/protocol/src/schemas/zod-schema.ts",
  "packages/core/package.json",
  "packages/core/tsconfig.json",
  "packages/core/src/index.ts",
  "packages/core/src/contracts/index.ts",
  "packages/core/src/context/index.ts",
  "packages/core/src/context/context-section.ts",
  "packages/core/src/context/context-packager.ts",
  "packages/core/src/json/json-contract.ts",
  "packages/core/src/registry/agent-package-registry-service.ts",
  "packages/core/src/registry/tool-registry.ts",
  "packages/core/src/registry/agent-package-author-source.ts",
  "packages/core/src/registry/package-registry.ts",
  "packages/core/src/registry/tool-registry-service.ts",
  "packages/core/src/permissions/run-permission-boundary.ts",
  "packages/core/src/permissions/permission-guard.ts",
  "packages/core/src/runtime/index.ts",
  "packages/core/src/runtime/model-runtime-failure.ts",
  "packages/core/src/runtime/run-orchestrator.ts",
  "packages/core/src/runtime/runtime-adapter.ts",
  "packages/core/src/runtime/runtime-adapter-registry.ts",
  "packages/core/src/runtime/runtime-event-sink.ts",
  "packages/core/src/runtime/runtime-tool-executor.ts",
  "packages/core/src/product-integration/index.ts",
  "packages/core/src/product-integration/product-integration-registry-service.ts",
  "packages/core/src/product-integration/product-integration-validation.ts",
  "packages/core/src/sessions/index.ts",
  "packages/core/src/sessions/agent-run-errors.ts",
  "packages/core/src/sessions/agent-run-repository-service.ts",
  "packages/core/src/sessions/agent-session-repository-service.ts",
  "packages/core/src/sessions/run-evidence-repository-service.ts",
  "packages/core/src/sessions/run-permission-boundary-repository-service.ts",
  "packages/core/src/sessions/session-world-resolver.ts",
  "packages/core/src/sessions/session-run-repository-service.ts",
  "packages/core/src/sessions/session-run-repository-services.ts",
  "packages/core/src/workers/index.ts",
  "packages/core/src/environments/index.ts",
  "packages/core/src/tools/index.ts",
  "packages/core/src/sandbox/index.ts",
  "packages/core/src/sandbox/k8s-job-builder.ts",
  "packages/core/src/sandbox/network-policy-builder.ts",
  "packages/core/src/storage/index.ts",
  "packages/core/src/storage/adapters/local-write-queue.ts",
  "packages/core/src/storage/adapters/mvp-repository-keys.ts",
  "packages/core/src/storage/adapters/postgres/postgres-storage-adapter.ts",
  "packages/core/src/storage/adapters/sqlite/sqlite-storage-adapter.ts",
  "packages/core/src/storage/adapter.ts",
  "packages/core/src/storage/config.ts",
  "packages/core/src/storage/schema.ts",
  "packages/core/src/storage/migration.ts",
  "packages/core/src/storage/postgres-schema-definition.ts",
  "packages/core/src/storage/postgres-schema.ts",
  "packages/core/src/storage/profile.ts",
  "packages/core/src/storage/repository-records.ts",
  "packages/core/src/storage/repository-set.ts",
  "packages/core/src/storage/in-memory-repositories.ts",
  "packages/core/src/storage/repositories.ts",
  "packages/core/src/storage/migrations/001_waggle_mvp.sql",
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
  "packages/runtime-pi/src/pi-coding-sdk-adapter.ts",
  "packages/runtime-pi/src/pi-core-adapter.ts",
  "packages/runtime-pi/src/pi-errors.ts",
  "packages/runtime-pi/src/pi-error-map.ts",
  "packages/runtime-pi/src/pi-tool-bridge.ts",
  "packages/runtime-pi/src/pi-event-bridge.ts",
  "packages/runtime-pi/src/pi-message-bridge.ts",
  "packages/runtime-pi/src/pi-model-bridge.ts",
  "packages/runtime-pi/src/pi-model-gateway.ts",
  "packages/runtime-pi/src/pi-resource-loader.ts",
  "packages/runtime-pi/src/pi-runtime-adapter.ts",
  "packages/runtime-pi/src/pi-session-manager.ts",
  "packages/runtime-pi/src/pi-session-factory.ts",
  "packages/runtime-pi/src/pi-settings.ts",
  "packages/runtime-pi/src/pi-tool-factory.ts",
  "packages/runtime-pi/src/types.ts",
  "test/buildManifest.test.mjs",
  "test/agentPackageAuthorSource.test.mjs",
  "test/controlPlaneApp.test.mjs",
  "test/mvpStorage.test.mjs",
  "test/permissionGuard.test.mjs",
  "test/piRuntimeAdapter.test.mjs",
  "test/framework.test.mjs"
];

const requiredWorkspaceDocs = [
  "../docs/README.md",
  "../docs/doc-structure.md",
  "../docs/product-positioning.md",
  "../docs/mvp-prd.md",
  "../docs/mvp-production-plan.md",
  "../docs/security-boundaries.md",
  "../docs/agent-package-contract.md",
  "../docs/external-product-integration.md",
  "../docs/public-api-contract.md"
];

const errors = [];
const packageJson = readJson("package.json");

for (const filePath of requiredFiles) {
  if (!existsSync(join(rootDir, filePath))) {
    errors.push(`missing required file: ${filePath}`);
  }
}

const hasParentWorkspaceDocs = existsSync(join(rootDir, "../docs/product-positioning.md"));
if (hasParentWorkspaceDocs) {
  for (const filePath of requiredWorkspaceDocs) {
    if (!existsSync(join(rootDir, filePath))) {
      errors.push(`missing required workspace doc: ${filePath}`);
    }
  }
}

for (const forbiddenJavaScriptSource of [
  "src/contracts.js",
  "src/jsonContract.js",
  "src/toolRegistry.js",
  "src/packageRegistry.js",
  "src/runPermissionBoundary.js",
  "src/permissionGuard.js",
  "src/index.js",
  "packages/core/src/contracts/index.js",
  "packages/core/src/json/json-contract.js",
  "packages/core/src/registry/tool-registry.js",
  "packages/core/src/registry/package-registry.js",
  "packages/core/src/permissions/run-permission-boundary.js",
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
const engineeringFramework = readText("docs/development/engineering-framework.md");
if (hasParentWorkspaceDocs) {
  const productPositioning = readText("../docs/product-positioning.md");
  for (const requiredPositioningSnippet of [
    "Waggle Product Positioning",
    "governed Agent Harness / Agent Control Plane",
    "explicit RunPermissionBoundaries",
    "Product Backend owns business data",
    "Waggle owns runtime governance",
    "Tool Proxy",
    "Agent power, product control"
  ]) {
    if (!productPositioning.includes(requiredPositioningSnippet)) {
      errors.push(`../docs/product-positioning.md must include positioning snippet: ${requiredPositioningSnippet}`);
    }
  }
}

const protocolProductPositioning = readText("packages/protocol/src/product-positioning.ts");
for (const requiredProtocolPositioningSnippet of [
  "waggleProductPositioning",
  "Agent power, product control",
  "Product Backend owns final business writes",
  "Tool Proxy is the only tool-call exit",
  "waggleForbiddenBoundaryConcepts",
  "waggleForbiddenToolPatterns"
]) {
  if (!protocolProductPositioning.includes(requiredProtocolPositioningSnippet)) {
    errors.push(`protocol product positioning module must include: ${requiredProtocolPositioningSnippet}`);
  }
}

if (hasParentWorkspaceDocs) {
  const mvpPrd = readText("../docs/mvp-prd.md");
  for (const requiredMvpPrdSnippet of [
    "Waggle MVP PRD v1.1",
    "Load a releasable `AgentPackage`",
    "Compile a `RunPermissionBoundary` for every `AgentRun`",
    "Route every tool call through Tool Proxy",
    "canonical Explain APIs under `/waggle/v1/explain/*`",
    "Canonical product-owned confirmation is `/waggle/v1/runs/{runId}/confirm`",
    "`@crewbeelab/waggle-sdk` builds and all subpath exports import",
    "Route drift, schema drift, error-code drift, SDK export drift"
  ]) {
    if (!mvpPrd.includes(requiredMvpPrdSnippet)) {
      errors.push(`../docs/mvp-prd.md must include MVP PRD snippet: ${requiredMvpPrdSnippet}`);
    }
  }
}

for (const requiredEngineeringFrameworkSnippet of [
  "Engineering Framework",
  "Waggle repository implementation alignment layer",
  "RunPermissionBoundary",
  "Tool Proxy",
  "AgentPackage registry routes are canonical under `/waggle/v1/packages`",
  "Run boundary inspection uses `/waggle/v1/runs/:runId/run-permission-boundary`",
  "run_permission_boundaries",
  "Protocol / SDK-first MVP baseline"
]) {
  if (!engineeringFramework.includes(requiredEngineeringFrameworkSnippet)) {
    errors.push(`docs/development/engineering-framework.md must include framework snippet: ${requiredEngineeringFrameworkSnippet}`);
  }
}

if (workspaceManifest.language !== "TypeScript") {
  errors.push("workspace manifest language must be TypeScript");
}

if (workspaceManifest.apiFramework !== "Fastify") {
  errors.push("workspace manifest API framework must be Fastify");
}

const workspacePackageNames = (workspaceManifest.packages ?? []).map((workspacePackage) => workspacePackage.name);
if (workspacePackageNames.length !== 3 || !workspacePackageNames.includes("protocol") || !workspacePackageNames.includes("core") || !workspacePackageNames.includes("runtime-pi")) {
  errors.push("workspace packages must stay limited to protocol, core, and runtime-pi at this stage");
}

const appNames = (workspaceManifest.apps ?? []).map((app) => app.name);
if (!appNames.includes("runner")) {
  errors.push("workspace apps must include runner as the sandbox execution boundary");
}
if (!appNames.includes("cli")) {
  errors.push("workspace apps must include cli as the HTTP-first Client Surface entrypoint");
}

if (workspaceManifest.contractFiles?.securityPolicy !== "config/security.policy.json") {
  errors.push("workspace manifest must point at canonical security policy");
}

if (workspaceManifest.contractFiles?.toolRegistry !== "config/tool-registry.sample.json") {
  errors.push("workspace manifest must point at canonical sample tool registry");
}

if (workspaceManifest.contractFiles?.packageRegistry !== "config/package-registry.sample.json") {
  errors.push("workspace manifest must point at canonical sample package registry");
}

if (workspaceManifest.contractFiles?.productIntegration !== "config/product-integration.sample.json") {
  errors.push("workspace manifest must point at canonical sample ProductIntegration");
}

if (workspaceManifest.contractFiles?.workerPools !== "config/worker-pools.sample.json") {
  errors.push("workspace manifest must point at canonical sample Worker Pools");
}

if (workspaceManifest.contractFiles?.sandboxProfiles !== "config/sandbox-profiles.sample.json") {
  errors.push("workspace manifest must point at canonical sample Sandbox Profiles");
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

for (const retiredPackage of ["runtime", "registry", "tools", "permissions", "sandbox", "memory", "models", "events", "trace", "audit", "evals", "release", "proposals"]) {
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

const protocolPackage = readJson("packages/protocol/package.json");
if (typeof protocolPackage.dependencies?.zod !== "string") {
  errors.push("protocol package must declare Zod dependency for runtime schema contracts");
}

const corePackage = readJson("packages/core/package.json");
if (typeof corePackage.dependencies?.pg !== "string") {
  errors.push("core package must declare pg dependency for PostgreSQL storage adapter");
}
if (typeof corePackage.devDependencies?.["@types/pg"] !== "string") {
  errors.push("core package must declare @types/pg dev dependency for PostgreSQL adapter typing");
}

const runtimePiPackage = readJson("packages/runtime-pi/package.json");
for (const piDependency of ["@earendil-works/pi-agent-core", "@earendil-works/pi-ai", "@earendil-works/pi-coding-agent"]) {
  if (runtimePiPackage.dependencies?.[piDependency] !== "0.80.10") {
    errors.push(`runtime-pi package must pin PI dependency ${piDependency}@0.80.10`);
  }
}

const securityPolicy = readJson("config/security.policy.json");
if (securityPolicy.defaultDecision !== "deny") {
  errors.push("security policy defaultDecision must be deny");
}

for (const pattern of ProtectedToolPatterns) {
  if (!securityPolicy.protectedToolPatterns?.includes(pattern)) {
    errors.push(`security policy must include protected pattern: ${pattern}`);
  }
}

if (securityPolicy.productIntegration?.businessEffectsOwnedBy !== "product_backend") {
  errors.push("Product Integration policy must keep business effects owned by Product Backend");
}

if (securityPolicy.productIntegration?.requiresUserConfirmationForBusinessWrites !== true) {
  errors.push("Product Integration business writes must require user confirmation");
}

if (securityPolicy.productIntegration?.directBusinessWriteByAgentAllowed !== false) {
  errors.push("Product Integration must deny direct business writes by Agent");
}

const dockerfile = readText("Dockerfile");
for (const requiredSnippet of [
  "node:24-bookworm-slim",
  "corepack prepare pnpm@11.1.2 --activate",
  "pnpm build:ts",
  "pnpm build:contracts",
  "WAGGLE_STORAGE_DRIVER=postgres",
  "HEALTHCHECK",
  "scripts/start.mjs"
]) {
  if (!dockerfile.includes(requiredSnippet)) {
    errors.push(`Dockerfile must include: ${requiredSnippet}`);
  }
}

const composeFile = readText("docker-compose.yml");
for (const requiredSnippet of [
  "name: crewbeelab-waggle",
  "postgres:16",
  "waggle-postgres-data",
  "WAGGLE_STORAGE_DRIVER: postgres",
  "WAGGLE_DATABASE_URL",
  "depends_on:",
  "condition: service_healthy",
  "/waggle/v1/health",
  "restart: unless-stopped"
]) {
  if (!composeFile.includes(requiredSnippet)) {
    errors.push(`docker-compose.yml must include: ${requiredSnippet}`);
  }
}

const piAdapter = readText("packages/runtime-pi/src/pi-adapter.ts");
if (!piAdapter.includes('toolEnabledNoTools: "builtin"') || !piAdapter.includes('noToolNoTools: "all"') || !piAdapter.includes("disableExtensionDiscovery: true")) {
  errors.push("PI adapter scaffold must encode tool-enabled noTools: builtin, no-tool noTools: all, and disabled extension discovery");
}

const controlPlaneRoutes = readText("apps/control-plane/src/routes/index.ts");
const controlPlaneRouteSources = `${readText("apps/control-plane/src/routes/package-routes.ts")}\n${readText("apps/control-plane/src/routes/project-routes.ts")}\n${readText("apps/control-plane/src/routes/session-routes.ts")}\n${readText("apps/control-plane/src/routes/run-routes.ts")}\n${readText("apps/control-plane/src/routes/product-integration-routes.ts")}\n${readText("apps/control-plane/src/routes/tool-routes.ts")}\n${readText("apps/control-plane/src/routes/system-routes.ts")}\n${readText("apps/control-plane/src/routes/dev-routes.ts")}\n${readText("apps/control-plane/src/routes/worker-routes.ts")}\n${readText("apps/control-plane/src/http-routes.ts")}\n${readText("packages/protocol/src/client/index.ts")}`;
  for (const requiredRouteSource of ["healthApiRoutes", "traceApiRoutes", "releaseApiRoutes", "productIntegrationApiRoutes", "sessionApiRoutes", "systemApiRoutes", "workerApiRoutes", "devApiRoutes"]) {
  if (!controlPlaneRoutes.includes(requiredRouteSource)) {
    errors.push(`control-plane routes index must include ${requiredRouteSource}`);
  }
}
if (controlPlaneRoutes.includes("productBoundaryApiRoutes")) {
  errors.push("Control Plane API routes must not expose ProductBoundary as a formal API surface; use ProductIntegration");
}
for (const requiredMvpRoute of [
  "/waggle/v1/packages",
  "/waggle/v1/packages/:packageId/versions/:version/eval",
  "/waggle/v1/packages/:packageId/versions/:version/deprecate",
  "/waggle/v1/projects",
  "/waggle/v1/projects:upsert",
  "/waggle/v1/projects/:projectId/archive",
  "/waggle/v1/projects/:projectId/sessions",
  "/waggle/v1/projects/:projectId/sessions/:sessionId",
  "/waggle/v1/projects/:projectId/sessions/:sessionId/archive",
  "/waggle/v1/projects/:projectId/sessions/:sessionId/close",
  "/waggle/v1/projects/:projectId/runs",
  "/waggle/v1/runs",
  "/waggle/v1/client/bootstrap",
  "/waggle/v1/client/compatibility",
  "/waggle/v1/callback-deliveries",
  "/waggle/v1/callback-deliveries/deliver-next",
  "/waggle/v1/sessions/:sessionId/runs",
  "/waggle/v1/runs/:runId/events:stream",
  "/waggle/v1/runs/:runId/events/stream",
  "/waggle/v1/confirmations/:confirmationId",
  "/waggle/v1/confirmations/:confirmationId/decide",
  "/waggle/v1/runs/:runId/confirmations/:confirmationId/decide",
  "/waggle/v1/sessions/:sessionId/session-world",
  "/waggle/v1/tools/validate",
  "/waggle/v1/tools/explain-permission",
  "/waggle/v1/product-integrations/:productId/disable",
  "/waggle/v1/explain/run-permission-boundary",
  "/waggle/v1/workers",
  "/waggle/v1/runtime-adapters/:adapterId/health"
]) {
  if (!controlPlaneRouteSources.includes(requiredMvpRoute)) {
    errors.push(`MVP PRD route surface must include ${requiredMvpRoute}`);
  }
}
if (controlPlaneRouteSources.includes("/waggle/v1/agent-packages")) {
  errors.push("MVP PRD route surface must use /packages and Project-first run creation without /agent-packages");
}
if (!controlPlaneRouteSources.includes("projects:upsert")) {
  errors.push("Project-first v1.2 route surface must include projects:upsert for externalRef idempotent Project resolution");
}

const sdkSchemaIndex = readText("packages/protocol/src/schemas/index.ts");
for (const requiredSchemaExport of ["runPermissionBoundaryJsonSchema", "productIntegrationManifestJsonSchema", "agentSessionRecordJsonSchema", "runnerWorkerPoolManifestJsonSchema", "sandboxProfileJsonSchema", "releaseRequestJsonSchema", "runRequestZodSchema", "productIntegrationManifestZodSchema", "zodRuntimeSchemaPlan"]) {
  if (!sdkSchemaIndex.includes(requiredSchemaExport)) {
    errors.push(`protocol schema index must export ${requiredSchemaExport}`);
  }
}

if (!readText("packages/protocol/src/schemas/agent-package-schema.ts").includes('kind: { const: "AgentPackage" }')) {
  errors.push("AgentPackage schema must model AgentPackage by semantic kind");
}
if (!readText("packages/protocol/src/schemas/product-integration-schema.ts").includes("dataBoundary")) {
  errors.push("ProductIntegration schema must model dataBoundary");
}
if (!readText("packages/protocol/src/schemas/tool-schema.ts").includes("toolProxyRequired")) {
  errors.push("Tool schema must require Tool Proxy execution");
}

const piRuntimeAdapter = readText("packages/runtime-pi/src/pi-runtime-adapter.ts");
const piCoreAdapter = readText("packages/runtime-pi/src/pi-core-adapter.ts");
const piCodingSdkAdapter = readText("packages/runtime-pi/src/pi-coding-sdk-adapter.ts");
const piToolBridge = readText("packages/runtime-pi/src/pi-tool-bridge.ts");
const piEventBridge = readText("packages/runtime-pi/src/pi-event-bridge.ts");
const piMessageBridge = readText("packages/runtime-pi/src/pi-message-bridge.ts");
const piErrors = readText("packages/runtime-pi/src/pi-errors.ts");
if (!piRuntimeAdapter.includes('productionAdapter: "pi-core"') || !piRuntimeAdapter.includes('debugAdapter: "pi-coding-sdk"') || !piRuntimeAdapter.includes('defaultLayer: "core"') || !piRuntimeAdapter.includes("defaultPiRuntimeAdapter") || !piRuntimeAdapter.includes("devPiRuntimeAdapter")) {
  errors.push("PI runtime adapter selector must default production runs to pi-core and reserve pi-coding-sdk for debug paths");
}
if (!piCoreAdapter.includes("@earendil-works/pi-agent-core") || !piCoreAdapter.includes("agentLoopContinue") || !piCoreAdapter.includes("waggleOwnsMessages: true") || !piCoreAdapter.includes("piSessionJsonlIsDurabilitySource: false")) {
  errors.push("PI core adapter scaffold must encode pi-agent-core agentLoopContinue, Waggle-owned messages, and Waggle durable logs");
}
if (!piCodingSdkAdapter.includes("@earendil-works/pi-coding-agent") || !piCodingSdkAdapter.includes("productionDefault: false")) {
  errors.push("PI coding SDK adapter scaffold must be non-production and tied to pi-coding-agent");
}
if (!piToolBridge.includes("toPiAgentTool") || !piToolBridge.includes("toPiCodingTool") || !piToolBridge.includes("RuntimeToolExecutor.execute") || !piToolBridge.includes("authoritativeToolBoundary")) {
  errors.push("PI tool bridge scaffold must expose core/coding tool conversion plans and keep RuntimeToolExecutor authoritative");
}
if (!piEventBridge.includes("mapPiEventToWaggle") || !piEventBridge.includes("message_end") || !piEventBridge.includes("tool_execution_end") || !piEventBridge.includes("monotonic_sequence_per_run")) {
  errors.push("PI event bridge scaffold must map PI core events to Waggle trace events with ordering invariants");
}
if (!piMessageBridge.includes("toPiMessages") || !piMessageBridge.includes("fromPiMessages") || !piMessageBridge.includes("AgentContext.systemPrompt_not_regular_message") || !piMessageBridge.includes("contextSectionDisplayOrder")) {
  errors.push("PI message bridge scaffold must source context priority from core context sections and encode system prompt placement");
}
if (!piErrors.includes("trace_persist_failed") || !piErrors.includes("failClosedOnPermissionUnknown") || !piErrors.includes("sanitizedErrorForModel")) {
  errors.push("PI error scaffold must encode fail-closed error taxonomy");
}

const coreRuntimeAdapter = readText("packages/core/src/runtime/runtime-adapter.ts");
if (!coreRuntimeAdapter.includes('"pi-core"') || !coreRuntimeAdapter.includes('"pi-coding-sdk"') || !coreRuntimeAdapter.includes("runtimePiDependencyAllowedInCore: false")) {
  errors.push("core runtime adapter contract must be runtime-agnostic and know pi-core/pi-coding-sdk kinds without importing PI");
}

const sqliteStorageAdapter = readText("packages/core/src/storage/adapters/sqlite/sqlite-storage-adapter.ts");
const postgresStorageAdapter = readText("packages/core/src/storage/adapters/postgres/postgres-storage-adapter.ts");
if (!sqliteStorageAdapter.includes('from "node:sqlite"') || !sqliteStorageAdapter.includes("LocalWriteQueue") || !sqliteStorageAdapter.includes("singleWriter")) {
  errors.push("SQLite storage adapter must use node:sqlite and preserve the LocalStorageService single-writer boundary");
}
if (!postgresStorageAdapter.includes('from "pg"') || !postgresStorageAdapter.includes("WAGGLE_DATABASE_URL") || !postgresStorageAdapter.includes("Pool")) {
  errors.push("PostgreSQL storage adapter must use pg Pool and WAGGLE_DATABASE_URL boundary");
}
if (!postgresStorageAdapter.includes("waggleInitialMigration.sql") || !postgresStorageAdapter.includes("pg_advisory_lock") || !postgresStorageAdapter.includes('initialMigrationId: waggleInitialMigration.id')) {
  errors.push("PostgreSQL storage adapter must execute the generated P0 migration SQL under an advisory migration lock");
}
const postgresSchema = readText("packages/core/src/storage/postgres-schema.ts");
for (const requiredCoordinationTable of ["idempotency_keys", "run_queue", "worker_leases", "worker_heartbeats", "outbox_events", "callback_deliveries", "retention_records"]) {
  if (!postgresSchema.includes(`name: "${requiredCoordinationTable}"`)) {
    errors.push(`PostgreSQL schema must include S1C durable coordination table: ${requiredCoordinationTable}`);
  }
}

const piSessionFactory = readText("packages/runtime-pi/src/pi-session-factory.ts");
if (!piSessionFactory.includes("SessionManager.inMemory") || !piSessionFactory.includes("SettingsManager.inMemory") || !piSessionFactory.includes("customTools")) {
  errors.push("PI session factory scaffold must use in-memory session/settings managers and Waggle custom tools");
}

const piResourceLoader = readText("packages/runtime-pi/src/pi-resource-loader.ts");
if (!piResourceLoader.includes("locked_waggle_resource_loader") || !piResourceLoader.includes("discoversProjectResources: false") || !piResourceLoader.includes("discoversGlobalResources: false")) {
  errors.push("PI resource loader scaffold must deny default project/global resource discovery");
}

if (securityPolicy.runtimeAdapters?.pi?.toolEnabledNoTools !== "builtin" || securityPolicy.runtimeAdapters?.pi?.noToolNoTools !== "all") {
  errors.push("security policy PI adapter config must use noTools builtin for tool-enabled runs and all for no-tool runs");
}

if (securityPolicy.runtimeAdapters?.pi?.defaultAdapterLayer !== "core" || securityPolicy.runtimeAdapters?.pi?.productionAdapter !== "pi-core" || securityPolicy.runtimeAdapters?.pi?.debugAdapter !== "pi-coding-sdk") {
  errors.push("security policy PI adapter config must default production to pi-core and reserve pi-coding-sdk as debug adapter");
}

if (securityPolicy.runtimeAdapters?.pi?.useLockedResourceLoader !== true || securityPolicy.runtimeAdapters?.pi?.useInMemorySessionManager !== true || securityPolicy.runtimeAdapters?.pi?.useInMemorySettingsManager !== true) {
  errors.push("security policy PI adapter config must require locked resources and in-memory PI managers");
}

if (securityPolicy.runtimeAdapters?.pi?.projectSettingsEnabled !== false || securityPolicy.runtimeAdapters?.pi?.sessionFilePersistenceEnabled !== false || securityPolicy.runtimeAdapters?.pi?.authFileEnabled !== false) {
  errors.push("security policy PI adapter config must disable project settings, PI session files, and auth files");
}

if (securityPolicy.runtimeAdapters?.pi?.customToolsSource !== "waggle-tool-registry" || securityPolicy.runtimeAdapters?.pi?.modelSource !== "waggle-model-gateway" || securityPolicy.runtimeAdapters?.pi?.piSessionJsonlDurabilitySource !== false) {
  errors.push("security policy PI adapter config must route tools/models through Waggle and use Waggle durable logs");
}

const runnerSource = `${readText("apps/runner/src/index.ts")}\n${readText("apps/runner/src/runner-config.ts")}\n${readText("apps/runner/src/main.ts")}\n${readText("apps/runner/src/load-run-envelope.ts")}\n${readText("apps/runner/src/run-once.ts")}\n${readText("apps/runner/src/run-pi-core.ts")}\n${readText("apps/runner/src/run-pi-coding-sdk.ts")}\n${readText("apps/runner/src/emit-run-event.ts")}\n${readText("apps/runner/src/shutdown.ts")}`;
if (!runnerSource.includes("sandbox_runner_image") || !runnerSource.includes("waggle_tool_proxy") || !runnerSource.includes("waggle_model_gateway")) {
  errors.push("runner app must encode sandbox runner and Tool Proxy boundaries");
}

if (!runnerSource.includes("WAGGLE_RUN_ENVELOPE_PATH") || !runnerSource.includes("PiCoreAdapter") || !runnerSource.includes("PiCodingSdkAdapter") || !runnerSource.includes("activeDeadlineSeconds")) {
  errors.push("runner app must encode run envelope loading, production PI core, debug PI coding SDK, and shutdown/timeout seams");
}

const sdkAndCoreSource = `${readText("packages/protocol/src/index.ts")}\n${readText("packages/protocol/src/runtime.ts")}\n${readText("packages/core/src/index.ts")}\n${readText("packages/core/src/runtime/runtime-adapter.ts")}`;
if (sdkAndCoreSource.includes("@earendil-works/")) {
  errors.push("protocol/core packages must not import or reference PI packages");
}

const runtimePiSource = `${readText("packages/runtime-pi/src/index.ts")}\n${piCoreAdapter}\n${piCodingSdkAdapter}\n${piToolBridge}\n${piEventBridge}\n${piMessageBridge}\n${readText("packages/runtime-pi/src/pi-model-bridge.ts")}`;
for (const requiredPiImport of [
  'from "@earendil-works/pi-agent-core"',
  'from "@earendil-works/pi-coding-agent"',
  'from "@earendil-works/pi-ai"'
]) {
  if (!runtimePiSource.includes(requiredPiImport)) {
    errors.push(`runtime-pi must import real PI API anchor: ${requiredPiImport}`);
  }
}

if (!runtimePiSource.includes("executesPiCore: true") || !runtimePiSource.includes("executesPiSdk: false")) {
  errors.push("runtime-pi must execute PI core while keeping PI coding SDK execution disabled for production paths");
}

const toolRegistry = readJson("config/tool-registry.sample.json");
errors.push(...validateToolRegistry(toolRegistry.tools));

for (const tool of toolRegistry.tools ?? []) {
  if (isProtectedTool(tool.name) && !isGovernedBuiltinShellToolDefinition(tool)) {
    errors.push(`tool registry contains protected tool: ${tool.name}`);
  }
}

const manifest = readJson("examples/sample-agent-package/agent.package.json");
errors.push(...validateAgentPackageManifest(manifest, toolRegistry.tools));

const packageRegistry = readJson("config/package-registry.sample.json");
const registeredSamplePackage = (packageRegistry.packages ?? []).find((registeredPackage) => registeredPackage.id === "sample.assistant");
if (!registeredSamplePackage) {
  errors.push("package registry must include sample.assistant example package");
} else if (registeredSamplePackage.workspacePackage !== false) {
  errors.push("sample.assistant must remain outside Waggle workspace packages");
}

const productIntegration = readJson("config/product-integration.sample.json");
errors.push(...validateProductIntegrationManifest(productIntegration));
errors.push(...validateToolRegistryAgainstProductIntegration(toolRegistry.tools, productIntegration));
if (productIntegration.productId !== manifest.productId) {
  errors.push("ProductIntegration and AgentPackage productId must match");
}

const workerPools = readJson("config/worker-pools.sample.json");
for (const requiredPoolId of ["runner-product-api", "runner-coding-workspace", "runner-native-harness", "runner-sandbox-job"]) {
  if (!(workerPools.pools ?? []).some((pool) => pool.poolId === requiredPoolId)) {
    errors.push(`worker pools must include ${requiredPoolId}`);
  }
}

const sandboxProfiles = readJson("config/sandbox-profiles.sample.json");
for (const requiredProfileId of ["product-api-no-sandbox", "workspace-native-harness", "high-risk-run-sandbox"]) {
  if (!(sandboxProfiles.profiles ?? []).some((profile) => profile.id === requiredProfileId)) {
    errors.push(`sandbox profiles must include ${requiredProfileId}`);
  }
}

function listFiles(relativePath) {
  if (relativePath.split("/").some((part) => part === "node_modules" || part === "dist")) {
    return [];
  }

  const absolutePath = join(rootDir, relativePath);
  if (!existsSync(absolutePath)) {
    return [];
  }

  const entry = statSync(absolutePath);
  if (entry.isFile()) {
    return [relativePath];
  }
  if (!entry.isDirectory()) {
    return [];
  }

  return readdirSync(absolutePath).flatMap((child) => listFiles(`${relativePath}/${child}`));
}

const forbiddenExecutionBoundaryConcepts = [
  "CapabilityToken",
  "RunPermissionSnapshot",
  "BoundaryClaims",
  "PermissionToken",
  "ExecutionToken",
  "AccessToken",
  "RunToken",
  "capability-token",
  "capabilityToken",
  "permission_snapshots",
  "run.waiting_product_confirmation"
];
const forbiddenFormalProductIntegrationAliases = [
  "ProductBoundaryManifest",
  "productBoundaryManifestJsonSchema",
  "productBoundaryManifestZodSchema",
  "productBoundaryApiRoutes",
  "product-boundary.sample",
  "product-boundary"
];
const executionBoundaryScanRoots = ["apps", "packages", "config", "scripts", "test", "workspace.manifest.json", "README.md", "Dockerfile", "docker-compose.yml"];
for (const filePath of executionBoundaryScanRoots.flatMap(listFiles)) {
  if (filePath === "scripts/diagnostics.mjs") {
    continue;
  }
  if (/\.(png|jpg|jpeg|gif|webp|ico|lock|tsbuildinfo)$/i.test(filePath)) {
    continue;
  }
  const content = readText(filePath);
  const matchedConcept = forbiddenExecutionBoundaryConcepts.find((concept) => content.includes(concept));
  if (matchedConcept) {
    errors.push(`forbidden execution-boundary concept in ${filePath}: ${matchedConcept}; use RunPermissionBoundary`);
  }
  const matchedProductIntegrationAlias = forbiddenFormalProductIntegrationAliases.find((concept) => content.includes(concept));
  if (matchedProductIntegrationAlias) {
    errors.push(`ProductIntegration is the product access contract; remove formal ProductBoundary alias in ${filePath}: ${matchedProductIntegrationAlias}`);
  }
}

const restrictedProductTerms = [
  ["Plan", "Bee"].join(""),
  ["plan", "bee"].join(""),
  ["Plan", "Bee", "Agent"].join(""),
  ["Action", "Plan"].join(""),
  ["To", "do"].join(""),
  ["to", "dos", "."].join(""),
  ["decision", "_", "council"].join(""),
  ["docs", "_", "assistant"].join("")
];
const productAgnosticScanRoots = [
  "apps",
  "packages",
  "config",
  "Dockerfile",
  "docker-compose.yml",
  "scripts",
  "test",
  "README.md",
  "workspace.manifest.json"
];

for (const filePath of productAgnosticScanRoots.flatMap(listFiles)) {
  if (/\.(png|jpg|jpeg|gif|webp|ico|lock|tsbuildinfo)$/i.test(filePath)) {
    continue;
  }
  const content = readText(filePath);
  const matchedTerm = restrictedProductTerms.find((term) => content.includes(term));
  if (matchedTerm) {
    errors.push(`product-specific naming is forbidden in ${filePath}: ${matchedTerm}`);
  }
}

for (const example of workspaceManifest.examples ?? []) {
  if (!/^(sample-agent-package|sample-product-integration|product-tool-provider-template|mock-product-callback|mock-runtime-agent)$/.test(example.name)) {
    errors.push(`examples must be sample/template/mock only: ${example.name}`);
  }
}

if (errors.length > 0) {
  console.error("Waggle diagnostics failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exitCode = 1;
} else {
  console.log(`Waggle diagnostics passed: ${requiredFiles.length} files, ${requiredWorkspaceDocs.length} workspace docs, ${workspaceManifest.apps.length} apps, ${workspaceManifest.packages.length} packages, ${toolRegistry.tools.length} tools, ${packageRegistry.packages.length} registered packages, ProductIntegration ${productIntegration.productId}.`);
}
