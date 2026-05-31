import assert from "node:assert/strict";
import { test } from "node:test";
import { EnvironmentPiModelGateway } from "../packages/runtime-pi/dist/index.js";

test("EnvironmentPiModelGateway resolves BigModel GLM through credential ref", async () => {
  const gateway = new EnvironmentPiModelGateway({ env: { ZAI_API_KEY: "test-secret-key" } });
  const resolved = await gateway.resolve({
    gateway: "waggle_model_gateway",
    source: "waggle_default",
    providerId: "zai",
    model: "glm-5.1",
    baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
    credentialRef: { kind: "env", ref: "ZAI_API_KEY" },
    thinkingLevel: "medium",
    rawProviderKeysAvailableToRunner: false
  });

  assert.equal(resolved.mode, "provider");
  assert.equal(resolved.model.provider, "zai");
  assert.equal(resolved.model.id, "glm-5.1");
  assert.equal(resolved.model.baseUrl, "https://open.bigmodel.cn/api/coding/paas/v4");
  assert.equal(resolved.apiKey, "test-secret-key");
  assert.equal(resolved.rawProviderKeysAvailableToRunner, false);
});

test("EnvironmentPiModelGateway fails closed when credential ref is unresolved", async () => {
  const gateway = new EnvironmentPiModelGateway({ env: {} });
  await assert.rejects(
    () => gateway.resolve({
      gateway: "waggle_model_gateway",
      source: "run_request",
      providerId: "zai",
      model: "glm-5.1",
      credentialRef: { kind: "env", ref: "ZAI_API_KEY" },
      rawProviderKeysAvailableToRunner: false
    }),
    /credential ref unresolved/
  );
});
