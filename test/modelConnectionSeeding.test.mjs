import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";
import { createControlPlaneServices } from "../apps/control-plane/dist/services.js";
import { LocalRunExecutionService } from "../packages/core/dist/index.js";

const codingId = "mconn_desktop_glm52_0721";
const standardId = "mconn_desktop_glm52_standard_0721";

test("development seed keeps Standard and Coding Plan Connections independent across restart", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-model-seed-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "developer-lite",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.db"),
    WAGGLE_MODEL_CONNECTION_SEED_FILE: "config/model-connections.development.json"
  });
  assert.equal(config.modelGateway.defaultModel.baseUrl, "https://open.bigmodel.cn/api/coding/paas/v4");
  const observedModels = new Map();
  const runtimeAdapter = { id: "model-authority-test", kind: "mock", async execute(input) { observedModels.set(input.runId, input.model); return { runId: input.runId, status: "completed", finalText: "MODEL_AUTHORITY_OK" }; } };
  const baseServices = await createControlPlaneServices(config);
  const services = { ...baseServices, runExecutions: new LocalRunExecutionService(baseServices.storage.repositories, { runtimeAdapter, defaultModel: config.modelGateway.defaultModel }) };
  const { app } = await createControlPlaneApp({ config, services });
  try {
    const connections = await services.storage.repositories.modelConnections.list();
    assert.equal(connections.filter((connection) => connection.providerId === "zai").length, 2);
    const standard = connections.find((connection) => connection.id === standardId);
    const coding = connections.find((connection) => connection.id === codingId);
    assert.equal(standard.displayName, "GLM-5.2 Standard API");
    assert.equal(standard.baseURL, "https://open.bigmodel.cn/api/paas/v4");
    assert.equal(coding.displayName, "GLM-5.2 Coding Plan");
    assert.equal(coding.baseURL, "https://open.bigmodel.cn/api/coding/paas/v4");
    assert.notEqual(standard.baseURL, coding.baseURL);
    assert.deepEqual(standard.credential, { type: "env_ref", envKey: "ZAI_API_KEY" });
    assert.deepEqual(coding.credential, { type: "env_ref", envKey: "ZAI_API_KEY" });

    await app.inject({ method: "POST", url: "/waggle/v1/sessions", payload: { id: "session_model_seed", productId: "sample.product", productSessionId: "product_model_seed", workspaceId: "workspace_model_seed", actorUserId: "user_model_seed", packageRef: { id: "sample.assistant", version: "0.7.0" } } });
    for (const [runId, modelRequest] of [["run_standard_seed", { connectionId: standardId }], ["run_coding_seed", { connectionId: codingId }], ["run_default_seed", undefined]]) {
      const payload = { id: runId, input: { type: "message", message: runId }, ...(modelRequest === undefined ? {} : { modelRequest }) };
      assert.equal((await app.inject({ method: "POST", url: "/waggle/v1/sessions/session_model_seed/runs", payload })).statusCode, 201);
      assert.equal((await app.inject({ method: "POST", url: `/waggle/v1/runs/${runId}/execute` })).json().run.status, "succeeded");
    }
    assert.equal(observedModels.get("run_standard_seed").baseUrl, "https://open.bigmodel.cn/api/paas/v4");
    assert.equal(observedModels.get("run_coding_seed").baseUrl, "https://open.bigmodel.cn/api/coding/paas/v4");
    assert.equal(observedModels.get("run_default_seed").baseUrl, "https://open.bigmodel.cn/api/coding/paas/v4");
    assert.equal(observedModels.get("run_standard_seed").providerId, "zai");
    assert.equal(observedModels.get("run_coding_seed").providerId, "zai");
    assert.equal(observedModels.get("run_default_seed").providerId, "zai");

    assert.equal((await app.inject({ method: "PATCH", url: `/waggle/v1/model-connections/${standardId}`, payload: { status: "disabled" } })).statusCode, 200);
  } finally {
    await app.close();
  }

  const restarted = await createControlPlaneServices(config);
  try {
    const connections = await restarted.storage.repositories.modelConnections.list();
    assert.equal(connections.filter((connection) => connection.providerId === "zai").length, 2);
    assert.equal(connections.find((connection) => connection.id === standardId).status, "disabled");
    assert.equal(connections.find((connection) => connection.id === codingId).status, "active");
    assert.notEqual(connections.find((connection) => connection.id === standardId).baseURL, connections.find((connection) => connection.id === codingId).baseURL);
  } finally {
    await restarted.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});
