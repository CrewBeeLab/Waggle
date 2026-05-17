import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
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

test("workspace manifest declares the architecture baseline", () => {
  const manifest = readJson("workspace.manifest.json");

  assert.equal(manifest.version, "0.4.0");
  assert.equal(manifest.language, "TypeScript");
  assert.equal(manifest.nodeRuntime, "24 LTS");
  assert.equal(manifest.apiFramework, "Fastify");
  assert.deepEqual(manifest.schemaStack, ["Zod", "JSON Schema"]);
  assert.ok(manifest.runtimeAdapters.includes("pi"));
  assert.ok(manifest.deployment.includes("Helm"));
});

test("monorepo workspaces contain required apps and packages", () => {
  const manifest = readJson("workspace.manifest.json");
  const appNames = manifest.apps.map((app) => app.name);
  const packageNames = manifest.packages.map((workspacePackage) => workspacePackage.name);

  assert.deepEqual(appNames, ["control-plane", "runner", "dev-console"]);
  for (const expectedPackage of [
    "sdk",
    "core",
    "runtime-pi"
  ]) {
    assert.ok(packageNames.includes(expectedPackage), expectedPackage);
  }

  for (const workspaceItem of [...manifest.apps, ...manifest.packages]) {
    assert.ok(existsSync(join(rootPath, workspaceItem.path, "package.json")), workspaceItem.path);
  }
});

test("workspace packages are intentionally consolidated", () => {
  const manifest = readJson("workspace.manifest.json");
  const packageNames = manifest.packages.map((workspacePackage) => workspacePackage.name);

  assert.deepEqual(packageNames, ["sdk", "core", "runtime-pi"]);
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
    "apps/control-plane/src/routes/product-boundary-routes.ts",
    "apps/control-plane/src/routes/tool-routes.ts",
    "apps/control-plane/src/routes/memory-routes.ts",
    "apps/control-plane/src/routes/proposal-routes.ts"
  ].map((path) => readText(path)).join("\n");
  const server = readText("apps/control-plane/src/server.ts");
  const plugins = readText("apps/control-plane/src/plugins/index.ts");

  for (const expectedRoute of [
    "/beeloop/v1/runs",
    "/beeloop/v1/runs/:runId/events",
    "/beeloop/v1/runs/:runId/trace",
    "/beeloop/v1/packages",
    "/beeloop/v1/tools",
    "/beeloop/v1/product-boundaries/:productId/validate",
    "/beeloop/v1/memory/propose-write",
    "/beeloop/v1/proposals/:proposalId/run-evals"
  ]) {
    assert.ok(routes.includes(expectedRoute), expectedRoute);
  }

  assert.ok(server.includes("fastify"));
  assert.ok(server.includes("contract_skeleton"));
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
  assert.ok(source.includes("beeloop_tool_proxy"));
  assert.ok(source.includes("beeloop_model_gateway"));
  assert.ok(source.includes("PiCoreAdapter"));
  assert.ok(source.includes("PiCodingSdkAdapter"));
  assert.ok(source.includes("activeDeadlineSeconds"));
});

test("v0.4 SDK and core skeletons expose schemas, product boundary, client, context, and storage seams", () => {
  for (const expectedFile of [
    "packages/sdk/src/schemas/index.ts",
    "packages/sdk/src/json-schema/index.ts",
    "packages/sdk/src/client/index.ts",
    "packages/sdk/src/types/index.ts",
    "packages/sdk/src/runtime.ts",
    "packages/sdk/src/product-boundary.ts",
    "packages/core/src/context/index.ts",
    "packages/core/src/storage/index.ts",
    "packages/core/src/product-boundary/index.ts",
    "packages/core/src/runtime/runtime-adapter.ts",
    "packages/core/src/runtime/runtime-adapter-registry.ts",
    "packages/core/src/runtime/runtime-tool-executor.ts"
  ]) {
    assert.ok(existsSync(join(rootPath, expectedFile)), expectedFile);
  }

  assert.ok(readText("packages/sdk/src/schemas/index.ts").includes("sdkSchemaDescriptors"));
  assert.ok(readText("packages/sdk/src/schemas/index.ts").includes("productBoundaryManifestJsonSchema"));
  assert.ok(readText("packages/sdk/src/runtime.ts").includes("RuntimeAdapter"));
  assert.ok(readText("packages/sdk/src/runtime.ts").includes("RuntimeExecutionInput"));
  assert.ok(readText("packages/core/src/runtime/runtime-adapter.ts").includes("runtimePiDependencyAllowedInCore: false"));
  assert.ok(readText("packages/core/src/context/context-packager.ts").includes("proposal_only"));
  assert.ok(readText("packages/core/src/storage/index.ts").includes("accessFromSandbox"));
});

test("Helm sandbox baseline encodes required hardening", () => {
  const values = readText("charts/beeloop/values.yaml");
  const runnerJob = readText("charts/beeloop/templates/runner-job.yaml");
  const networkPolicy = readText("charts/beeloop/templates/networkpolicy-sandbox.yaml");

  assert.ok(values.includes("disableBuiltinTools: true"));
  assert.ok(values.includes("disableExtensionDiscovery: true"));
  assert.ok(runnerJob.includes("automountServiceAccountToken: false"));
  assert.ok(runnerJob.includes("readOnlyRootFilesystem: true"));
  assert.ok(runnerJob.includes("allowPrivilegeEscalation: false"));
  assert.ok(runnerJob.includes('drop: ["ALL"]'));
  assert.ok(networkPolicy.includes("policyTypes:"));
  assert.ok(networkPolicy.includes("Egress"));
  assert.ok(networkPolicy.includes("product-tool-provider"));
});

test("sample package and Product Boundary preserve product/backend ownership boundary", () => {
  const agentPackage = readJson("examples/sample-agent-package/agent.package.json");
  const productBoundary = readJson("config/product-boundary.sample.v0.4.json");

  assert.equal(agentPackage.id, "sample-agent");
  assert.equal(agentPackage.productId, productBoundary.productId);
  assert.equal(productBoundary.businessEffects.owner, "product_backend");
  assert.equal(productBoundary.businessEffects.directWriteByAgentAllowed, false);
});
