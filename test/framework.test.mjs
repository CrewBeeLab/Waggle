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

  assert.deepEqual(appNames, ["control-plane", "dev-console"]);
  for (const expectedPackage of [
    "runtime",
    "runtime-pi",
    "registry",
    "tools",
    "permissions",
    "sandbox",
    "memory",
    "models",
    "events",
    "trace",
    "audit",
    "evals",
    "release",
    "proposals",
    "sdk",
    "planbee-agent"
  ]) {
    assert.ok(packageNames.includes(expectedPackage), expectedPackage);
  }

  for (const workspaceItem of [...manifest.apps, ...manifest.packages]) {
    assert.ok(existsSync(join(rootPath, workspaceItem.path, "package.json")), workspaceItem.path);
  }
});

test("Control Plane exposes architecture API surface", () => {
  const routes = readText("apps/control-plane/src/routes.ts");

  for (const expectedRoute of [
    "/beeloop/v1/runs",
    "/beeloop/v1/runs/:runId/events",
    "/beeloop/v1/runs/:runId/trace",
    "/beeloop/v1/packages",
    "/beeloop/v1/tools",
    "/beeloop/v1/memory/propose-write",
    "/beeloop/v1/proposals/:proposalId/run-evals"
  ]) {
    assert.ok(routes.includes(expectedRoute), expectedRoute);
  }
});

test("PI adapter scaffold disables unsafe built-ins and extension discovery", () => {
  const source = readText("packages/runtime-pi/src/index.ts");

  assert.ok(source.includes('noTools: "all"'));
  assert.ok(source.includes("disableBuiltinTools: true"));
  assert.ok(source.includes("disableExtensionDiscovery: true"));
  assert.ok(source.includes("toolProxyOnly: true"));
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
  assert.ok(networkPolicy.includes("planbee-api"));
});

test("PlanBee run example preserves product/backend ownership boundary", () => {
  const runRequest = readJson("examples/planbee-agent-loader/run-request.example.json");

  assert.equal(runRequest.agentId, "planbee-agent");
  assert.equal(runRequest.mode, "todo_manager");
  assert.equal(runRequest.packageRef.id, "planbee-agent");
  assert.ok(runRequest.callbackUrl.includes("planbee-api/internal"));
});
