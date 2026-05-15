import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const rootUrl = new URL("..", import.meta.url);

function readText(path) {
  return readFileSync(new URL(path, rootUrl), "utf8");
}

test("PI runtime adapter encodes tool-enabled and no-tool noTools modes", () => {
  const adapter = readText("packages/runtime-pi/src/pi-adapter.ts");
  const sessionFactory = readText("packages/runtime-pi/src/pi-session-factory.ts");
  const securityPolicy = readText("config/security.policy.v0.3.json");

  assert.ok(adapter.includes('toolEnabledNoTools: "builtin"'));
  assert.ok(adapter.includes('noToolNoTools: "all"'));
  assert.ok(adapter.includes("selectPiNoToolsMode"));
  assert.ok(sessionFactory.includes("customTools"));
  assert.ok(sessionFactory.includes("tools: session.activeToolNames"));
  assert.ok(securityPolicy.includes('"toolEnabledNoTools": "builtin"'));
  assert.ok(securityPolicy.includes('"noToolNoTools": "all"'));
});

test("PI runtime adapter denies default discovery and routes tools through BeeLoop", () => {
  const files = [
    "packages/runtime-pi/src/pi-resource-loader.ts",
    "packages/runtime-pi/src/pi-settings.ts",
    "packages/runtime-pi/src/pi-tool-factory.ts",
    "packages/runtime-pi/src/pi-runtime-adapter.ts"
  ].map((path) => readText(path)).join("\n");

  assert.ok(files.includes("locked_beeloop_resource_loader"));
  assert.ok(files.includes("discoversProjectResources: false"));
  assert.ok(files.includes("discoversGlobalResources: false"));
  assert.ok(files.includes("SettingsManager.inMemory"));
  assert.ok(files.includes("RuntimeToolExecutor.execute"));
  assert.ok(files.includes("executesPiSdk: false"));
});

test("runner exposes run envelope and run-once framework seams", () => {
  const runner = [
    "apps/runner/src/load-run-envelope.ts",
    "apps/runner/src/runner-services.ts",
    "apps/runner/src/run-once.ts",
    "apps/runner/src/main.ts"
  ].map((path) => readText(path)).join("\n");

  assert.ok(runner.includes("BEELOOP_RUN_ENVELOPE_PATH"));
  assert.ok(runner.includes("RuntimeToolExecutor via BeeLoop Tool Proxy"));
  assert.ok(runner.includes("RuntimeEventSink to Control Plane"));
  assert.ok(runner.includes("PiRuntimeAdapter"));
});
