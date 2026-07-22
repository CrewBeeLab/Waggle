import assert from "node:assert/strict";
import { test } from "node:test";
import { EnvironmentPiModelGateway } from "../packages/runtime-pi/dist/index.js";

test("EnvironmentPiModelGateway resolves BigModel GLM through credential ref", async () => {
  const gateway = new EnvironmentPiModelGateway({ env: { ZAI_API_KEY: "test-secret-key" } });
  const resolved = await gateway.resolve({
    gateway: "waggle_model_gateway",
    source: "waggle_default",
    providerId: "zai",
    model: "glm-5.2",
    baseUrl: "https://api.z.ai/api/coding/paas/v4",
    credentialRef: { kind: "env", ref: "ZAI_API_KEY" },
    thinkingLevel: "medium",
    rawProviderKeysAvailableToRunner: false
  });

  assert.equal(resolved.mode, "provider");
  assert.equal(resolved.model.provider, "zai");
  assert.equal(resolved.model.id, "glm-5.2");
  assert.equal(resolved.model.api, "openai-completions");
  assert.equal(resolved.model.baseUrl, "https://api.z.ai/api/coding/paas/v4");
  assert.equal(resolved.model.reasoning, true);
  assert.deepEqual(resolved.model.input, ["text"]);
  assert.equal(resolved.model.contextWindow, 1_000_000);
  assert.equal(resolved.model.maxTokens, 131_072);
  assert.equal(resolved.model.compat?.zaiToolStream, true);
  assert.equal(resolved.model.compat?.supportsReasoningEffort, true);
  assert.equal(resolved.apiKey, "test-secret-key");
  assert.equal(resolved.rawProviderKeysAvailableToRunner, false);
});

test("EnvironmentPiModelGateway fails closed when credential ref is unresolved", async () => {
  for (const env of [{}, { ZAI_API_KEY: "   " }]) {
    const gateway = new EnvironmentPiModelGateway({ env });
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
  }
});

test("EnvironmentPiModelGateway honors explicit custom adapters and credentialless Ollama", async () => {
  const gateway = new EnvironmentPiModelGateway({ env: { ANTHROPIC_API_KEY: "test-anthropic-key" } });
  const anthropic = await gateway.resolve({
    gateway: "waggle_model_gateway",
    source: "run_request",
    providerId: "company-anthropic",
    providerKind: "anthropic-messages",
    model: "company-sonnet",
    baseUrl: "https://llm.example.com",
    credentialRef: { kind: "env", ref: "ANTHROPIC_API_KEY" },
    rawProviderKeysAvailableToRunner: false
  });
  assert.equal(anthropic.model.api, "anthropic-messages");
  assert.equal(anthropic.model.baseUrl, "https://llm.example.com");

  const ollama = await gateway.resolve({
    gateway: "waggle_model_gateway",
    source: "run_request",
    providerId: "ollama",
    providerKind: "ollama",
    model: "qwen-coder",
    baseUrl: "http://127.0.0.1:11434/v1",
    rawProviderKeysAvailableToRunner: false
  });
  assert.equal(ollama.model.api, "openai-completions");
  assert.equal(ollama.apiKey, undefined);
});

test("EnvironmentPiModelGateway resolves secret-store credential refs through injected resolver", async () => {
  const gateway = new EnvironmentPiModelGateway({
    env: {},
    secretStoreCredentialResolver: ({ credentialRef, selection }) => credentialRef.kind === "secret_store" && credentialRef.ref === "model/zai" && selection.providerId === "zai" ? "secret-store-key" : undefined
  });

  const resolved = await gateway.resolve({
    gateway: "waggle_model_gateway",
    source: "run_request",
    providerId: "zai",
    model: "glm-5.1",
    credentialRef: { kind: "secret_store", ref: "model/zai" },
    rawProviderKeysAvailableToRunner: false
  });

  assert.equal(resolved.mode, "provider");
  assert.equal(resolved.apiKey, "secret-store-key");
  assert.deepEqual(resolved.credentialRef, { kind: "secret_store", ref: "model/zai" });
  assert.equal(resolved.rawProviderKeysAvailableToRunner, false);
});

test("EnvironmentPiModelGateway resolves product-integration credential refs through injected resolver", async () => {
  const gateway = new EnvironmentPiModelGateway({
    env: {},
    productIntegrationCredentialResolver: ({ credentialRef }) => credentialRef.kind === "product_integration" && credentialRef.productId === "product_1" ? "product-model-key" : undefined
  });

  const resolved = await gateway.resolve({
    gateway: "waggle_model_gateway",
    source: "run_request",
    providerId: "zai",
    model: "glm-5.1",
    credentialRef: { kind: "product_integration", ref: "default-model-key", productId: "product_1" },
    rawProviderKeysAvailableToRunner: false
  });

  assert.equal(resolved.mode, "provider");
  assert.equal(resolved.apiKey, "product-model-key");
  assert.deepEqual(resolved.credentialRef, { kind: "product_integration", ref: "default-model-key", productId: "product_1" });
  assert.equal(resolved.rawProviderKeysAvailableToRunner, false);
});

test("EnvironmentPiModelGateway fails closed for secret-store and product-integration refs without resolvers", async () => {
  const gateway = new EnvironmentPiModelGateway({ env: {} });

  await assert.rejects(
    () => gateway.resolve({
      gateway: "waggle_model_gateway",
      source: "run_request",
      providerId: "zai",
      model: "glm-5.1",
      credentialRef: { kind: "secret_store", ref: "model/zai" },
      rawProviderKeysAvailableToRunner: false
    }),
    /credentialKind=secret_store/
  );

  await assert.rejects(
    () => gateway.resolve({
      gateway: "waggle_model_gateway",
      source: "run_request",
      providerId: "zai",
      model: "glm-5.1",
      credentialRef: { kind: "product_integration", ref: "default-model-key", productId: "product_1" },
      rawProviderKeysAvailableToRunner: false
    }),
    /credentialKind=product_integration/
  );
});

test("EnvironmentPiModelGateway does not leak resolver errors", async () => {
  const gateway = new EnvironmentPiModelGateway({
    env: {},
    secretStoreCredentialResolver: () => {
      throw new Error("apiKey=leaked-secret");
    }
  });

  await assert.rejects(
    () => gateway.resolve({
      gateway: "waggle_model_gateway",
      source: "run_request",
      providerId: "zai",
      model: "glm-5.1",
      credentialRef: { kind: "secret_store", ref: "model/zai" },
      rawProviderKeysAvailableToRunner: false
    }),
    (error) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /credential ref unresolved/);
      assert.equal(error.message.includes("leaked-secret"), false);
      return true;
    }
  );
});
