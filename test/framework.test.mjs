import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const rootUrl = new URL("..", import.meta.url);
const rootPath = fileURLToPath(rootUrl);

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, rootUrl), "utf8"));
}

function readText(path) {
  return readFileSync(new URL(path, rootUrl), "utf8");
}

function listFiles(relativePath) {
  if (relativePath.split("/").some((part) => part === "node_modules" || part === "dist")) {
    return [];
  }
  const absolutePath = join(rootPath, relativePath);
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

test("workspace manifest declares the architecture baseline", () => {
  const manifest = readJson("workspace.manifest.json");

  assert.equal(manifest.language, "TypeScript");
  assert.equal(manifest.nodeRuntime, "24 LTS");
  assert.equal(manifest.apiFramework, "Fastify");
  assert.deepEqual(manifest.schemaStack, ["Zod", "JSON Schema"]);
  assert.ok(manifest.runtimeAdapters.includes("pi"));
  assert.ok(manifest.deployment.includes("Docker Compose"));
});

test("monorepo workspaces contain required apps and packages", () => {
  const manifest = readJson("workspace.manifest.json");
  const appNames = manifest.apps.map((app) => app.name);
  const packageNames = manifest.packages.map((workspacePackage) => workspacePackage.name);

  assert.deepEqual(appNames, ["control-plane", "runner", "dev-console", "cli"]);
  for (const expectedPackage of [
    "protocol",
    "core",
    "runtime-pi"
  ]) {
    assert.ok(packageNames.includes(expectedPackage), expectedPackage);
  }

  for (const workspaceItem of [...manifest.apps, ...manifest.packages]) {
    assert.ok(existsSync(join(rootPath, workspaceItem.path, "package.json")), workspaceItem.path);
  }
});

test("packaged workspace app entrypoints resolve to compiled dist", () => {
  for (const packagePath of ["apps/control-plane/package.json", "apps/runner/package.json", "apps/dev-console/package.json"]) {
    assert.equal(readJson(packagePath).main, "dist/index.js", packagePath);
  }
});

test("workspace packages are intentionally consolidated", () => {
  const manifest = readJson("workspace.manifest.json");
  const packageNames = manifest.packages.map((workspacePackage) => workspacePackage.name);

  assert.deepEqual(packageNames, ["protocol", "core", "runtime-pi"]);
});

test("sample Agent Package is an example rather than a workspace package", () => {
  const manifest = readJson("workspace.manifest.json");
  const packageNames = manifest.packages.map((workspacePackage) => workspacePackage.name);
  const exampleNames = manifest.examples.map((example) => example.name);

  assert.ok(!packageNames.includes("sample-agent"));
  assert.ok(exampleNames.includes("sample-agent-package"));
  assert.ok(exampleNames.includes("product-tool-provider-template"));
  assert.ok(exampleNames.includes("mock-product-callback"));
  assert.ok(existsSync(join(rootPath, "examples", "sample-agent-package", "agent.package.json")));
});

test("Control Plane exposes architecture API surface", () => {
  const routes = [
    "apps/control-plane/src/routes/run-routes.ts",
    "apps/control-plane/src/routes/package-routes.ts",
    "apps/control-plane/src/routes/product-integration-routes.ts",
    "apps/control-plane/src/routes/project-routes.ts",
    "apps/control-plane/src/routes/session-routes.ts",
    "apps/control-plane/src/routes/system-routes.ts",
    "apps/control-plane/src/routes/tool-routes.ts",
    "apps/control-plane/src/routes/trace-routes.ts",
    "apps/control-plane/src/routes/worker-routes.ts",
    "apps/control-plane/src/routes/memory-routes.ts",
    "apps/control-plane/src/routes/proposal-routes.ts",
    "apps/control-plane/src/routes/dev-routes.ts"
  ].map((path) => readText(path)).join("\n");
  const server = readText("apps/control-plane/src/server.ts");
  const plugins = readText("apps/control-plane/src/plugins/index.ts");

  for (const expectedRoute of [
    "/waggle/v1/sessions/:sessionId/runs",
    "/waggle/v1/runs/:runId/events",
    "/waggle/v1/runs/:runId/events:stream",
    "/waggle/v1/runs/:runId/events/stream",
    "/waggle/v1/runs/:runId/trace",
    "/waggle/v1/runs/:runId/evidence",
    "/waggle/v1/runs/:runId/run-permission-boundary",
    "/waggle/v1/runs/:runId/permissions",
    "/waggle/v1/runs/:runId/confirm",
    "/waggle/v1/runs/:runId/confirmations",
    "/waggle/v1/runs/:runId/confirmations/:confirmationId/decide",
    "/waggle/v1/confirmations/:confirmationId",
    "/waggle/v1/confirmations/:confirmationId/decide",
    "/waggle/v1/runs/:runId/audit",
    "/waggle/v1/runs/:runId/tool-calls",
    "/waggle/v1/runs/:runId/tool-calls/:toolCallId",
    "/waggle/v1/runs/:runId/tool-calls/:toolCallId/output",
    "/waggle/v1/dev/runs/:runId/tool-calls/:toolCallId/raw-output",
    "/waggle/v1/runs/:runId/diffs/:diffId",
    "/waggle/v1/runs/:runId/diffs/:diffId/files/:path",
    "/waggle/v1/runs/:runId/permission-decisions",
    "/waggle/v1/projects",
    "/waggle/v1/projects:upsert",
    "/waggle/v1/projects/:projectId",
    "/waggle/v1/projects/:projectId/archive",
    "/waggle/v1/projects/:projectId/doctor",
    "/waggle/v1/projects/:projectId/agent-packages",
    "/waggle/v1/projects/:projectId/sessions",
    "/waggle/v1/projects/:projectId/sessions/:sessionId",
    "/waggle/v1/projects/:projectId/sessions/:sessionId/archive",
    "/waggle/v1/projects/:projectId/sessions/:sessionId/close",
    "/waggle/v1/projects/:projectId/runs",
    "/waggle/v1/runs",
    "/waggle/internal/v1/projects/:projectId/workspaces",
    "/waggle/internal/v1/workspaces/:workspaceId",
    "/waggle/internal/v1/runs/:runId/workspace-view",
    "/waggle/v1/packages",
    "/waggle/v1/packages/:packageId/versions",
    "/waggle/v1/packages/:packageId/versions/:version",
    "/waggle/v1/packages/:packageId/versions/:version/eval",
    "/waggle/v1/packages/:packageId/versions/:version/deprecate",
    "/waggle/v1/tools",
    "/waggle/v1/tools/validate",
    "/waggle/v1/tools/explain-permission",
    "/waggle/v1/product-integrations",
    "/waggle/v1/providers/bundles",
    "/waggle/v1/providers/installations",
    "/waggle/v1/providers/installations/:installationId/verify",
    "/waggle/v1/providers/installations/:installationId/suspend",
    "/waggle/v1/providers/installations/:installationId/deprecate",
    "/waggle/v1/provider-availability",
    "/waggle/v1/provider-availability/:availabilityId",
    "/waggle/v1/provider-availability/:availabilityId/disable",
    "/waggle/v1/runs/:runId/provider-surface",
    "/waggle/v1/runs/:runId/provider-surface/explain",
    "/waggle/v1/product-integrations/:productId/verify",
    "/waggle/v1/product-integrations/:productId/disable",
    "/waggle/v1/worker-pools",
    "/waggle/v1/workers",
    "/waggle/v1/runtime-adapters",
    "/waggle/v1/runtime-adapters/:adapterId/health",
    "/waggle/v1/sandbox-profiles",
    "/waggle/v1/sessions/:sessionId/session-world",
    "/waggle/v1/explain/run-permission-boundary",
    "/waggle/v1/explain/tool-call",
    "/waggle/v1/dev/explain/run-permission-boundary",
    "/waggle/v1/dev/explain/tool-call",
    "/waggle/console",
    "/waggle/console/app.js",
    "/waggle/v1/dev-console/capabilities",
    "/waggle/v1/memory/propose-write",
    "/waggle/v1/proposals/:proposalId/run-evals"
  ]) {
    assert.ok(routes.includes(expectedRoute), expectedRoute);
  }

  assert.ok(server.includes("fastify"));
  assert.ok(server.includes("routePrefixes"));
  assert.ok(routes.includes("/waggle/v1/system/storage"));
  assert.ok(routes.includes("/waggle/v1/compatibility"));
  assert.ok(routes.includes("/waggle/v1/client/bootstrap"));
  assert.ok(routes.includes("/waggle/v1/client/compatibility"));
  assert.ok(routes.includes("/waggle/v1/doctor"));
  assert.ok(routes.includes("/waggle/v1/protocol"));
  assert.ok(routes.includes("/waggle/v1/openapi.json"));
  assert.ok(routes.includes("/waggle/v1/schemas/:schemaName.json"));
  assert.ok(!routes.includes("/waggle/v1/agent-packages"));
  assert.ok(routes.includes('path: "/waggle/v1/runs"'));
  assert.ok(plugins.includes("securityPolicyPluginPlan"));
  assert.ok(plugins.includes("schemaPluginPlan"));
});

test("PI adapter scaffold disables unsafe built-ins and extension discovery", () => {
  const source = `${readText("packages/runtime-pi/src/pi-adapter.ts")}\n${readText("packages/runtime-pi/src/pi-tool-bridge.ts")}\n${readText("packages/runtime-pi/src/pi-session-manager.ts")}\n${readText("packages/runtime-pi/src/pi-session-factory.ts")}`;

  assert.ok(source.includes('toolEnabledNoTools: "builtin"'));
  assert.ok(source.includes('noToolNoTools: "all"'));
  assert.ok(source.includes("disableBuiltinTools: true"));
  assert.ok(source.includes("disableExtensionDiscovery: true"));
  assert.ok(source.includes("toolProxyOnly: true"));
  assert.ok(source.includes("SessionManager.inMemory"));
  assert.ok(source.includes("SettingsManager.inMemory"));
  assert.ok(readText("packages/runtime-pi/src/pi-core-adapter.ts").includes("agentLoopContinue"));
  assert.ok(readText("packages/runtime-pi/src/pi-coding-sdk-adapter.ts").includes("@earendil-works/pi-coding-agent"));
});

test("runner app encodes sandbox execution boundary", () => {
  const source = `${readText("apps/runner/src/index.ts")}\n${readText("apps/runner/src/runner-config.ts")}\n${readText("apps/runner/src/main.ts")}\n${readText("apps/runner/src/pi-session-runner.ts")}\n${readText("apps/runner/src/run-pi-core.ts")}\n${readText("apps/runner/src/run-pi-coding-sdk.ts")}\n${readText("apps/runner/src/emit-run-event.ts")}\n${readText("apps/runner/src/shutdown.ts")}`;

  assert.ok(source.includes("sandbox_runner_image"));
  assert.ok(source.includes("runtimeAdapter: \"pi\""));
  assert.ok(source.includes("waggle_tool_proxy"));
  assert.ok(source.includes("waggle_model_gateway"));
  assert.ok(source.includes("PiCoreAdapter"));
  assert.ok(source.includes("PiCodingSdkAdapter"));
  assert.ok(source.includes("activeDeadlineSeconds"));
});

test("SDK and core skeletons expose schemas, product integration, sessions, workers, run permission boundaries, context, and storage seams", () => {
  for (const expectedFile of [
    "packages/protocol/src/schemas/index.ts",
    "packages/protocol/src/json-schema/index.ts",
    "packages/protocol/src/client/index.ts",
    "packages/protocol/src/types/index.ts",
    "packages/protocol/src/runtime.ts",
    "packages/protocol/src/session.ts",
    "packages/protocol/src/sandbox-profile.ts",
    "packages/protocol/src/product-integration.ts",
    "packages/protocol/src/worker.ts",
    "packages/core/src/context/index.ts",
    "packages/core/src/storage/index.ts",
    "packages/core/src/storage/adapters/local-write-queue.ts",
    "packages/core/src/storage/adapters/postgres/postgres-storage-adapter.ts",
    "packages/core/src/storage/adapters/sqlite/sqlite-storage-adapter.ts",
    "packages/core/src/product-integration/index.ts",
    "packages/core/src/sessions/index.ts",
    "packages/core/src/workers/index.ts",
    "packages/core/src/environments/index.ts",
    "packages/core/src/runtime/runtime-adapter.ts",
    "packages/core/src/runtime/runtime-adapter-registry.ts",
    "packages/core/src/runtime/runtime-tool-executor.ts"
  ]) {
    assert.ok(existsSync(join(rootPath, expectedFile)), expectedFile);
  }

  assert.ok(readText("packages/protocol/src/schemas/index.ts").includes("sdkSchemaDescriptors"));
  assert.ok(readText("packages/protocol/src/schemas/index.ts").includes("productIntegrationManifestJsonSchema"));
  assert.ok(readText("packages/protocol/src/json-schema/index.ts").includes("businessEffectProposalJsonSchema"));
  assert.ok(readText("packages/protocol/src/json-schema/index.ts").includes("confirmationResultJsonSchema"));
  assert.ok(readText("packages/protocol/src/schemas/index.ts").includes("runnerWorkerPoolManifestJsonSchema"));
  assert.ok(readText("packages/protocol/src/schemas/index.ts").includes("sandboxProfileJsonSchema"));
  assert.ok(readText("packages/protocol/src/runtime.ts").includes("RuntimeAdapter"));
  assert.ok(readText("packages/protocol/src/runtime.ts").includes("RuntimeTurnInput"));
  assert.ok(readText("packages/protocol/src/runtime.ts").includes("RuntimeExecutionInput"));
  assert.ok(readText("packages/protocol/src/run-permission-boundary.ts").includes("RunPermissionBoundary"));
  assert.ok(!readText("packages/protocol/src/schemas/zod-schema.ts").includes("packageRef: z.object"));
  assert.ok(readText("packages/core/src/workers/index.ts").includes("long_running_worker"));
  assert.ok(readText("packages/core/src/runtime/runtime-adapter.ts").includes("runtimePiDependencyAllowedInCore: false"));
  assert.ok(readText("packages/core/src/context/context-packager.ts").includes("proposal_only"));
  assert.ok(readText("packages/core/src/storage/index.ts").includes("accessFromSandbox"));
  assert.ok(readText("packages/core/src/storage/index.ts").includes("storageProfileArchitecture"));
  assert.ok(readText("packages/core/src/storage/config.ts").includes("WAGGLE_DATABASE_URL"));
  assert.ok(readText("packages/core/src/storage/adapters/sqlite/sqlite-storage-adapter.ts").includes("node:sqlite"));
  assert.ok(readText("packages/core/src/storage/adapters/postgres/postgres-storage-adapter.ts").includes("from \"pg\""));
  assert.ok(readText("docs/development/storage-profile-architecture.md").includes("Waggle Storage Profile Architecture"));
});

test("framework contracts are encoded in protocol and core surfaces", () => {
  const sdkContracts = [
    "packages/protocol/src/product-integration.ts",
    "packages/protocol/src/product-positioning.ts",
    "packages/protocol/src/agent-package.ts",
    "packages/protocol/src/tool.ts",
    "packages/protocol/src/session.ts",
    "packages/protocol/src/run-permission-boundary.ts",
    "packages/protocol/src/trace.ts",
    "packages/protocol/src/proposal.ts",
    "packages/protocol/src/error-codes.ts",
    "packages/protocol/src/runtime.ts",
    "packages/protocol/src/explain.ts",
    "packages/protocol/src/index.ts"
  ].map((path) => readText(path)).join("\n");
  const coreContracts = [
    "packages/core/src/contracts/index.ts",
    "packages/core/src/storage/schema.ts",
    "packages/core/src/tools/index.ts",
    "packages/core/src/runtime/runtime-adapter.ts",
    "packages/core/src/permissions/run-permission-boundary.ts",
    "packages/core/src/sessions/session-world-resolver.ts",
    "packages/core/src/context/context-packager.ts",
    "packages/core/src/workers/index.ts",
    "packages/core/src/sandbox/index.ts"
  ].map((path) => readText(path)).join("\n");
  const devConsole = readText("apps/dev-console/src/index.ts");

  for (const expected of [
    "ProductIntegrationManifest",
    "ProductIntegrationCompatibilityManifest",
    "ProviderBundle",
    "ConfirmationBridgeDefinition",
    "AgentPackageBundleManifest",
    "RegisteredToolDefinition",
    "waggleProductPositioning",
    "agentPackageInvariants",
    "productIntegrationInvariants",
    "toolDefinitionInvariants",
    "RunPermissionBoundaryRecord",
    "ToolBoundaryRule",
    "RunEvent",
    "BusinessEffectProposal",
    "RuntimeAdapterContract",
    "RunPermissionBoundaryExplain",
    "ToolCallExplainResult",
    "waggleErrorCodeRegistry",
    "claude-code"
  ]) {
    assert.ok(sdkContracts.includes(expected), expected);
  }

  for (const expected of [
    "WaggleCoreObjects",
    "WaggleApiSurface",
    "WaggleImplementationPhases",
    "WaggleSecurityInvariants",
    "waggleControlPlaneTables",
    "runPermissionBoundariesTableContract",
    "toolProxyExecutionFlow",
    "createToolProxyPipeline",
    "runtimeAdapterExecutionContract",
    "validateRunPermissionBoundary",
    "resolveSessionWorld",
    "modelContext",
    "runtimeContext",
    "selectWorkerPool",
    "resolveSandboxProfile",
    "runner_worker_pools",
    "idx_trace_events_run_seq"
  ]) {
    assert.ok(coreContracts.includes(expected), expected);
  }

  for (const expectedArea of [
    "product-integrations",
    "agent-sessions",
    "run-permission-boundaries",
    "tool-calls",
    "business-effect-proposals",
    "native-runtime-sessions",
    "explain-tools"
  ]) {
    assert.ok(devConsole.includes(expectedArea), expectedArea);
  }
});

test("Docker Compose server baseline uses PostgreSQL and health checks", () => {
  const dockerfile = readText("Dockerfile");
  const composeFile = readText("docker-compose.yml");

  assert.ok(dockerfile.includes("WAGGLE_STORAGE_DRIVER=postgres"));
  assert.ok(dockerfile.includes("HEALTHCHECK"));
  assert.ok(dockerfile.includes('CMD ["node", "scripts/start.mjs"]'));
  assert.ok(!dockerfile.includes('--environment", "release'));
  assert.ok(composeFile.includes("name: crewbeelab-waggle"));
  assert.ok(composeFile.includes("postgres:16"));
  assert.ok(composeFile.includes("waggle-postgres-data"));
  assert.ok(composeFile.includes("WAGGLE_STORAGE_DRIVER: postgres"));
  assert.ok(composeFile.includes("condition: service_healthy"));
  assert.ok(composeFile.includes("/waggle/v1/health"));
  assert.ok(composeFile.includes("ZAI_API_KEY: ${ZAI_API_KEY:-}"));
  assert.ok(!composeFile.includes("replace-with-local-model-provider-key"));
});

test("Compose helper scripts pin project name and allow explicit legacy overrides", () => {
  const runNode = (args, env = {}) => {
    const result = spawnSync(process.execPath, args, {
      cwd: rootPath,
      env: { ...process.env, ...env },
      encoding: "utf8"
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout;
  };

  assert.match(runNode(["scripts/deploy.mjs", "--environment", "development", "--target", "compose", "--profile", "developer-lite", "--database", "postgres", "--dry-run"]), /--project-name crewbeelab-waggle/);
  assert.match(runNode(["scripts/restart.mjs", "--target", "compose", "--dry-run", "--no-build"]), /--project-name crewbeelab-waggle/);
  assert.doesNotMatch(runNode(["scripts/restart.mjs", "--target", "compose", "--dry-run", "--no-build"]), /--build/);

  assert.match(runNode(["scripts/deploy.mjs", "--target", "compose", "--database", "postgres", "--dry-run"], { WAGGLE_COMPOSE_PROJECT_NAME: "legacy-waggle" }), /--project-name legacy-waggle/);
  assert.match(runNode(["scripts/restart.mjs", "--target", "compose", "--dry-run"], { COMPOSE_PROJECT_NAME: "compose-env-waggle" }), /--project-name compose-env-waggle/);
  assert.match(runNode(["scripts/deploy.mjs", "--target", "compose", "--database", "postgres", "--project-name", "explicit-waggle", "--dry-run"], { WAGGLE_COMPOSE_PROJECT_NAME: "legacy-waggle" }), /--project-name explicit-waggle/);
});

test("sample package and Product Integration preserve product/backend ownership boundary", () => {
  const agentPackage = readJson("examples/sample-agent-package/agent.package.json");
  const productIntegration = readJson("config/product-integration.sample.json");
  const workerPools = readJson("config/worker-pools.sample.json");
  const sandboxProfiles = readJson("config/sandbox-profiles.sample.json");

  assert.equal(agentPackage.packageId, "sample.assistant");
  assert.equal(agentPackage.id, "sample.assistant");
  assert.equal(agentPackage.productId, productIntegration.productId);
  assert.equal(productIntegration.confirmationBridge.type, "product_owned");
  assert.equal(productIntegration.dataBoundary.businessDatabaseOwner, "product_backend");
  assert.equal(productIntegration.dataBoundary.finalBusinessWriteOwner, "product_backend");
  assert.equal(productIntegration.dataBoundary.productCredentialVisibility, "tool_proxy_only");
  assert.equal(productIntegration.dataBoundary.waggleMayStoreBusinessObjects, false);
  for (const tool of readJson("config/tool-registry.sample.json").tools) {
    assert.equal(tool.toolProxyRequired, true);
  }
  const toolNames = new Set(readJson("config/tool-registry.sample.json").tools.map((tool) => tool.name));
  assert.ok(toolNames.has("workspace.patch"));
  assert.ok(toolNames.has("workspace.diff"));
  assert.ok(toolNames.has("workspace.revert"));
  assert.ok(toolNames.has("shell.exec"));
  assert.ok(workerPools.pools.some((pool) => pool.poolId === "runner-product-api"));
  assert.ok(sandboxProfiles.profiles.some((profile) => profile.id === "product-api-no-sandbox"));
  assert.ok(sandboxProfiles.profiles.some((profile) => profile.id === "workspace-process-guard" && profile.backend === "process" && profile.filesystem === "staged"));
  assert.ok(sandboxProfiles.profiles.some((profile) => profile.id === "coding-git-worktree-staged" && profile.backend === "git_worktree" && profile.filesystem === "staged"));
});

test("formal engineering surfaces use Provider Surface and RunPermissionBoundary naming", () => {
  const forbiddenExecutionBoundaryConcepts = [
    ["Capability", "Token"].join(""),
    ["Run", "Permission", "Snapshot"].join(""),
    ["Boundary", "Claims"].join(""),
    ["Permission", "Token"].join(""),
    ["Execution", "Token"].join(""),
    ["Access", "Token"].join(""),
    ["Run", "Token"].join(""),
    ["permission", "snapshots"].join("_"),
    ["product", "boundary"].join("-")
  ];
  const scanRoots = ["apps", "packages", "config", "charts", "scripts", "workspace.manifest.json", "README.md"];

  for (const filePath of scanRoots.flatMap(listFiles)) {
    if (filePath === "scripts/diagnostics.mjs" || /\.(png|jpg|jpeg|gif|webp|ico|lock|tsbuildinfo)$/i.test(filePath)) {
      continue;
    }
    const content = readText(filePath);
    for (const forbidden of forbiddenExecutionBoundaryConcepts) {
      assert.ok(!content.includes(forbidden), `${filePath} must not contain ${forbidden}`);
    }
  }
});
