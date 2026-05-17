import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const rootUrl = new URL("..", import.meta.url);

function readText(path) {
  return readFileSync(new URL(path, rootUrl), "utf8");
}

test("PI runtime adapter encodes tool-enabled and no-tool noTools policies", () => {
  const adapter = readText("packages/runtime-pi/src/pi-adapter.ts");
  const sessionFactory = readText("packages/runtime-pi/src/pi-session-factory.ts");
  const securityPolicy = readText("config/security.policy.v0.5.json");

  assert.ok(adapter.includes('toolEnabledNoTools: "builtin"'));
  assert.ok(adapter.includes('noToolNoTools: "all"'));
  assert.ok(adapter.includes("selectPiNoToolsMode"));
  assert.ok(sessionFactory.includes("customTools"));
  assert.ok(sessionFactory.includes("tools: session.activeToolNames"));
  assert.ok(securityPolicy.includes('"toolEnabledNoTools": "builtin"'));
  assert.ok(securityPolicy.includes('"noToolNoTools": "all"'));
  assert.ok(securityPolicy.includes('"projectSettingsEnabled": false'));
  assert.ok(securityPolicy.includes('"sessionFilePersistenceEnabled": false'));
  assert.ok(securityPolicy.includes('"authFileEnabled": false'));
});

test("PI runtime adapter uses core layer as production default", () => {
  const runtimeAdapter = readText("packages/runtime-pi/src/pi-runtime-adapter.ts");
  const coreAdapter = readText("packages/runtime-pi/src/pi-core-adapter.ts");
  const codingSdkAdapter = readText("packages/runtime-pi/src/pi-coding-sdk-adapter.ts");
  const runtimePiPackage = readText("packages/runtime-pi/package.json");
  const securityPolicy = readText("config/security.policy.v0.5.json");
  const runner = readText("apps/runner/src/run-once.ts");

  assert.ok(runtimeAdapter.includes('productionAdapter: "pi-core"'));
  assert.ok(runtimeAdapter.includes('debugAdapter: "pi-coding-sdk"'));
  assert.ok(runtimeAdapter.includes('defaultLayer: "core"'));
  assert.ok(runtimeAdapter.includes("defaultPiRuntimeAdapter"));
  assert.ok(runtimeAdapter.includes("devPiRuntimeAdapter"));
  assert.ok(coreAdapter.includes('packageName: "@earendil-works/pi-agent-core"'));
  assert.ok(coreAdapter.includes('from "@earendil-works/pi-agent-core"'));
  assert.ok(coreAdapter.includes("agentLoopContinue"));
  assert.ok(coreAdapter.includes('api: "agentLoopContinue"'));
  assert.ok(coreAdapter.includes('agentClass: "Agent"'));
  assert.ok(coreAdapter.includes("piSessionJsonlIsDurabilitySource: false"));
  assert.ok(coreAdapter.includes("beeLoopOwnsMessages: true"));
  assert.ok(codingSdkAdapter.includes('packageName: "@earendil-works/pi-coding-agent"'));
  assert.ok(codingSdkAdapter.includes('from "@earendil-works/pi-coding-agent"'));
  assert.ok(codingSdkAdapter.includes("createAgentSession"));
  assert.ok(codingSdkAdapter.includes("productionDefault: false"));
  assert.ok(runtimePiPackage.includes('"@earendil-works/pi-agent-core": "0.74.0"'));
  assert.ok(runtimePiPackage.includes('"@earendil-works/pi-ai": "0.74.0"'));
  assert.ok(runtimePiPackage.includes('"@earendil-works/pi-coding-agent": "0.74.0"'));
  assert.ok(securityPolicy.includes('"productionAdapter": "pi-core"'));
  assert.ok(securityPolicy.includes('"debugAdapter": "pi-coding-sdk"'));
  assert.ok(runner.includes("PiCoreAdapter"));
});

test("PI runtime adapter denies default discovery and routes tools through BeeLoop", () => {
  const files = [
    "packages/runtime-pi/src/pi-resource-loader.ts",
    "packages/runtime-pi/src/pi-settings.ts",
    "packages/runtime-pi/src/pi-tool-factory.ts",
    "packages/runtime-pi/src/pi-tool-bridge.ts",
    "packages/runtime-pi/src/pi-event-bridge.ts",
    "packages/runtime-pi/src/pi-message-bridge.ts",
    "packages/runtime-pi/src/pi-errors.ts",
    "packages/runtime-pi/src/pi-core-adapter.ts",
    "packages/runtime-pi/src/pi-coding-sdk-adapter.ts",
    "packages/runtime-pi/src/pi-runtime-adapter.ts"
  ].map((path) => readText(path)).join("\n");

  assert.ok(files.includes("locked_beeloop_resource_loader"));
  assert.ok(files.includes("discoversProjectResources: false"));
  assert.ok(files.includes("discoversGlobalResources: false"));
  assert.ok(files.includes("SettingsManager.inMemory"));
  assert.ok(files.includes("RuntimeToolExecutor.execute"));
  assert.ok(files.includes("authoritativePermissionBoundary"));
  assert.ok(files.includes("mapPiEventToBeeLoop"));
  assert.ok(files.includes("toPiMessages"));
  assert.ok(files.includes("trace_persist_failed"));
  assert.ok(files.includes("executesPiSdk: false"));
  assert.ok(files.includes("executesPiCore: false"));
});

test("only runtime-pi imports PI packages", () => {
  const sdkCore = [
    "packages/sdk/src/index.ts",
    "packages/sdk/src/runtime.ts",
    "packages/core/src/index.ts",
    "packages/core/src/runtime/runtime-adapter.ts",
    "packages/core/src/runtime/runtime-adapter-registry.ts"
  ].map((path) => readText(path)).join("\n");
  const runtimePi = [
    "packages/runtime-pi/src/pi-core-adapter.ts",
    "packages/runtime-pi/src/pi-coding-sdk-adapter.ts",
    "packages/runtime-pi/src/pi-model-bridge.ts",
    "packages/runtime-pi/src/pi-tool-bridge.ts"
  ].map((path) => readText(path)).join("\n");

  assert.ok(!sdkCore.includes("@earendil-works/"));
  assert.ok(runtimePi.includes('from "@earendil-works/pi-agent-core"'));
  assert.ok(runtimePi.includes('from "@earendil-works/pi-coding-agent"'));
  assert.ok(runtimePi.includes('from "@earendil-works/pi-ai"'));
});

test("runner exposes run envelope, dual adapter, and shutdown framework seams", () => {
  const runner = [
    "apps/runner/src/load-run-envelope.ts",
    "apps/runner/src/runner-services.ts",
    "apps/runner/src/run-once.ts",
    "apps/runner/src/run-pi-core.ts",
    "apps/runner/src/run-pi-coding-sdk.ts",
    "apps/runner/src/emit-run-event.ts",
    "apps/runner/src/shutdown.ts",
    "apps/runner/src/main.ts"
  ].map((path) => readText(path)).join("\n");

  assert.ok(runner.includes("BEELOOP_RUN_ENVELOPE_PATH"));
  assert.ok(runner.includes("RuntimeToolExecutor via BeeLoop Tool Proxy"));
  assert.ok(runner.includes("RuntimeEventSink to Control Plane"));
  assert.ok(runner.includes("PiCoreAdapter"));
  assert.ok(runner.includes("PiCodingSdkAdapter"));
  assert.ok(runner.includes("activeDeadlineSeconds"));
});

test("PI v0.2 documentation and exported API mention required bridges", () => {
  const doc = readText("docs/pi-runtime-adapter-integration.md");
  const index = readText("packages/runtime-pi/src/index.ts");

  assert.ok(doc.includes("BeeLoop should not be a wrapper around PI"));
  assert.ok(doc.includes("PI_BUILTIN_TOOLS_ENABLED=false"));
  assert.ok(doc.includes("RuntimeToolExecutor.execute"));
  assert.ok(index.includes("./pi-message-bridge.js"));
  assert.ok(index.includes("./pi-errors.js"));
  assert.ok(index.includes("./types.js"));
});
