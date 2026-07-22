import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";
import { createControlPlaneServices } from "../apps/control-plane/dist/services.js";
import { LocalRunExecutionService } from "../packages/core/dist/index.js";
import { classifyPiModelRuntimeFailure } from "../packages/runtime-pi/dist/index.js";

const localModel = { providerId: "local_faux", model: "local-deterministic-runtime" };

test("PI model failure classifier exposes stable bounded recovery metadata", () => {
  const cases = [
    [Object.assign(new Error("Connection error. https://provider.example/v1?token=RAW_TOKEN"), { cause: { code: "ECONNRESET" } }), "model_provider_connection_failed", "connection", true, undefined],
    [Object.assign(new Error("401: raw provider body apiKey=RAW_KEY"), { status: 401 }), "model_provider_authentication_failed", "authentication", false, 401],
    [Object.assign(new Error("Forbidden Authorization: Bearer RAW_BEARER"), { statusCode: 403 }), "model_provider_authentication_failed", "authentication", false, 403],
    [new Error("model credential ref unresolved for provider=zai credentialKind=env"), "model_provider_authentication_failed", "authentication", false, undefined],
    [Object.assign(new Error("Too many requests"), { status: 429 }), "model_provider_rate_limited", "rate_limit", true, 429],
    [Object.assign(new Error('{"code":"1113","message":"余额不足或无可用资源包"}'), { status: 429, code: "1113" }), "model_provider_quota_exhausted", "quota", false, 429],
    [Object.assign(new Error("request timed out"), { cause: { code: "ETIMEDOUT" } }), "model_provider_timeout", "timeout", true, undefined],
    [new Error("response schema validation failed: secret=RAW_SCHEMA_SECRET"), "model_provider_invalid_response", "invalid_response", false, undefined],
    [new Error("model_output_limit_reached"), "model_output_limit_reached", "output_limit", false, undefined],
    [new Error("adapter invariant failed: password=RAW_PASSWORD"), "model_adapter_failed", "adapter", false, undefined]
  ];

  for (const [error, code, category, retryable, upstreamStatus] of cases) {
    const failure = classifyPiModelRuntimeFailure(error);
    assert.equal(failure.code, code);
    assert.equal(failure.category, category);
    assert.equal(failure.retryable, retryable);
    assert.equal(failure.upstreamStatus, upstreamStatus);
    const serialized = JSON.stringify(failure);
    for (const secret of ["RAW_TOKEN", "RAW_KEY", "RAW_BEARER", "RAW_SCHEMA_SECRET", "RAW_PASSWORD", "provider.example"]) {
      assert.equal(serialized.includes(secret), false);
    }
  }
});

test("Run detail, events, trace, and evidence retain the same structured model failure", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-model-failure-"));
  const config = loadControlPlaneConfigFromEnv({ WAGGLE_PROFILE: "desktop-local", WAGGLE_STORAGE_DRIVER: "sqlite", WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.db") });
  const baseServices = await createControlPlaneServices(config);
  const failure = {
    code: "model_provider_rate_limited",
    category: "rate_limit",
    message: "Model provider rate limit reached. Retry later.",
    retryable: true,
    upstreamStatus: 429,
    providerCode: "rate_limit_exceeded"
  };
  const runtimeAdapter = { id: "model-failure-test", kind: "mock", async execute(input) { return { runId: input.runId, status: "failed", failure, error: failure.message }; } };
  const services = { ...baseServices, runExecutions: new LocalRunExecutionService(baseServices.storage.repositories, { runtimeAdapter, defaultModel: localModel }) };
  const { app } = await createControlPlaneApp({ config, services });
  try {
    await app.inject({ method: "POST", url: "/waggle/v1/sessions", payload: { id: "session_model_failure", productId: "sample.product", productSessionId: "product_model_failure", workspaceId: "workspace_model_failure", actorUserId: "user_model_failure", packageRef: { id: "sample.assistant", version: "0.7.0" } } });
    const created = await app.inject({ method: "POST", url: "/waggle/v1/sessions/session_model_failure/runs", payload: { id: "run_model_failure", input: { type: "message", message: "Exercise structured failure" }, model: localModel } });
    assert.equal(created.statusCode, 201);
    const executed = await app.inject({ method: "POST", url: "/waggle/v1/runs/run_model_failure/execute" });
    assert.equal(executed.statusCode, 200);
    assert.equal(executed.json().run.status, "failed");
    assert.deepEqual(executed.json().run.failure, { code: failure.code, category: failure.category, reason: failure.message, retryable: true, upstreamStatus: 429, providerCode: "rate_limit_exceeded" });

    const detail = (await app.inject({ method: "GET", url: "/waggle/v1/runs/run_model_failure" })).json();
    const events = (await app.inject({ method: "GET", url: "/waggle/v1/runs/run_model_failure/events" })).json().events;
    const trace = (await app.inject({ method: "GET", url: "/waggle/v1/runs/run_model_failure/trace" })).json().events;
    const evidence = (await app.inject({ method: "GET", url: "/waggle/v1/runs/run_model_failure/evidence" })).json();
    const failedEvent = events.find((event) => event.type === "run.failed");
    const failedTrace = trace.find((event) => event.type === "run.failed");
    for (const projection of [failedEvent.payload, failedTrace.payload, evidence.events.find((event) => event.type === "run.failed").payload, evidence.trace.find((event) => event.type === "run.failed").payload]) {
      assert.equal(projection.code, failure.code);
      assert.equal(projection.category, failure.category);
      assert.equal(projection.reason, failure.message);
      assert.equal(projection.message, failure.message);
      assert.equal(projection.retryable, true);
      assert.equal(projection.upstreamStatus, 429);
      assert.equal(projection.providerCode, "rate_limit_exceeded");
    }
    assert.deepEqual(detail.failure, evidence.run.failure);
    const serialized = JSON.stringify({ detail, events, trace, evidence });
    assert.equal(serialized.includes("Authorization"), false);
    assert.equal(serialized.includes("apiKey"), false);
    assert.equal(serialized.includes("credentialValue"), false);
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});
