import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";
import { createControlPlaneRunnerConfig, loadRunEnvelopeFromPath, runControlPlaneRunner, runOnceWithEnvelope, RunnerControlPlaneError } from "../apps/runner/dist/index.js";

const localFauxModel = { providerId: "local_faux", model: "local-deterministic-runtime" };

test("runner run-once consumes a prepared RunEnvelope with a runtime adapter", async () => {
  let flushed = false;
  let capturedRunId;
  const envelope = {
    kind: "WaggleRunnerRunEnvelope",
    loadedFrom: "WAGGLE_RUN_ENVELOPE_PATH",
    runtimeInput: {
      runId: "run_envelope_1",
      projectId: "project_envelope_1",
      sessionId: "session_envelope_1",
      packageId: "sample.assistant",
      packageVersion: "0.7.0",
      productId: "sample-product",
      workspaceId: "workspace_envelope_1",
      actorUserId: "user_envelope_1",
      prompt: "Run from envelope",
      systemPrompt: "System prompt",
      contextMessages: [{ role: "user", content: "Prior context" }],
      packageBundle: { packageId: "sample.assistant" },
      allowedTools: [],
      runPermissionBoundary: { kind: "RunPermissionBoundary", boundaryId: "rpb_envelope_1", runId: "run_envelope_1", sessionId: "session_envelope_1", packageId: "sample.assistant", productId: "sample-product", workspaceId: "workspace_envelope_1", actorUserId: "user_envelope_1", packageVersion: "0.7.0", environmentRef: "env_envelope_1", allowedTools: [], deniedTools: ["shell.*"], askTools: [], confirmationRules: [], sandboxRules: [], auditRequired: true, policyHash: "sha256:test", compiledAt: "2026-05-30T00:00:00.000Z", expiresAt: "2026-05-30T01:00:00.000Z" },
      sandbox: { runRoot: "/run", cwd: "/run/workspace", agentDir: "/run/agent", scratchDir: "/run/scratch", packageDir: "/run/package", contextDir: "/run/context", filesystem: "ephemeral_readonly_root" },
      model: { providerId: "local_faux", model: "local-deterministic-runtime", gateway: "waggle_model_gateway", source: "waggle_default", rawProviderKeysAvailableToRunner: false },
      eventSink: { emit: async () => {}, flush: async () => { flushed = true; } },
      toolExecutor: { execute: async () => { throw new Error("no tools expected"); } }
    }
  };
  const result = await runOnceWithEnvelope(envelope, {
    adapter: {
      id: "test-runner-adapter",
      kind: "mock",
      execute: async (runtimeInput) => {
        capturedRunId = runtimeInput.runId;
        return { runId: runtimeInput.runId, status: "completed", finalText: "ok" };
      }
    }
  });

  assert.equal(capturedRunId, "run_envelope_1");
  assert.equal(result.status, "completed");
  assert.equal(result.flushedEventSink, true);
  assert.equal(flushed, true);
});

test("runner loads and validates a serialized RunEnvelope path", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-run-envelope-"));
  try {
    const envelopePath = join(tempDir, "run-envelope.json");
    writeFileSync(envelopePath, JSON.stringify({ kind: "WaggleRunnerRunEnvelope", runtimeInput: { runId: "run_file_1", sessionId: "session_file_1", packageId: "sample.assistant" } }), "utf8");
    const envelope = loadRunEnvelopeFromPath(envelopePath);
    assert.equal(envelope.runtimeInput.runId, "run_file_1");
    assert.equal(envelope.loadedFrom, "WAGGLE_RUN_ENVELOPE_PATH");
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("runner Control Plane poller calls execute-next for a local RunnerWorker", async () => {
  const calls = [];
  const responses = [
    { status: "executed", workerId: "worker_process_1", result: { run: { id: "run_process_1", status: "succeeded" } } },
    { status: "idle", workerId: "worker_process_1", poolId: "runner-product-api" }
  ];
  const fetch = async (input, init) => {
    calls.push({ input: input.toString(), init });
    const next = responses.shift();
    return {
      ok: true,
      status: 200,
      async json() {
        return next;
      }
    };
  };

  const events = [];
  const result = await runControlPlaneRunner({
    config: {
      controlPlaneBaseUrl: "http://control-plane.local",
      workerId: "worker_process_1",
      poolId: "runner-product-api",
      pollIntervalMs: 0,
      requestTimeoutMs: 1_000,
      maxPolls: 2,
      stopWhenIdle: true
    },
    fetch,
    onEvent: (event) => events.push(event)
  });

  assert.equal(result.polls, 2);
  assert.equal(result.executed, 1);
  assert.equal(result.idle, 1);
  assert.deepEqual(events.map((event) => event.status), ["executed", "idle"]);
  assert.equal(calls[0].input, "http://control-plane.local/waggle/v1/workers/worker_process_1/execute-next");
  assert.equal(calls[0].init.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].init.body), { poolId: "runner-product-api" });
});

test("runner Control Plane poller can recover from configured transient failures", async () => {
  const calls = [];
  const fetch = async (input, init) => {
    calls.push({ input: input.toString(), init });
    if (calls.length === 1) {
      return {
        ok: false,
        status: 503,
        async json() {
          return { error: "temporarily_unavailable" };
        }
      };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return { status: "executed", workerId: "worker_process_1", poolId: "runner-product-api", result: { run: { id: "run_process_1", status: "succeeded" } } };
      }
    };
  };

  const events = [];
  const result = await runControlPlaneRunner({
    config: {
      controlPlaneBaseUrl: "http://control-plane.local",
      workerId: "worker_process_1",
      poolId: "runner-product-api",
      pollIntervalMs: 0,
      failureBackoffMs: 0,
      requestTimeoutMs: 1_000,
      maxPolls: 2,
      maxConsecutiveFailures: 1
    },
    fetch,
    onEvent: (event) => events.push(event)
  });

  assert.equal(result.polls, 2);
  assert.equal(result.failures, 1);
  assert.equal(result.executed, 1);
  assert.equal(result.stopReason, "max_polls");
  assert.deepEqual(events.map((event) => event.status), ["failure", "executed"]);
  assert.equal(events[0].errorCode, "control_plane_http_error");
});

test("runner Control Plane poller stops cleanly when aborted", async () => {
  const result = await runControlPlaneRunner({
    config: {
      controlPlaneBaseUrl: "http://control-plane.local",
      workerId: "worker_process_1",
      maxPolls: 2,
      pollIntervalMs: 0,
      requestTimeoutMs: 1_000
    },
    signal: AbortSignal.abort(),
    fetch: async () => {
      throw new Error("fetch should not be called after pre-abort");
    }
  });

  assert.equal(result.polls, 0);
  assert.equal(result.executed, 0);
  assert.equal(result.failures, 0);
  assert.equal(result.stopReason, "aborted");
});

test("runner Control Plane poller executes a queued run through the Control Plane route", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-runner-poller-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });
  const { app } = await createControlPlaneApp({ config });
  try {
    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_runner_process_1",
        productId: "sample-product",
        productSessionId: "product_session_runner_process_1",
        workspaceId: "workspace_runner_process_1",
        actorUserId: "user_runner_process_1",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);

    const createRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_runner_process_1/runs",
      payload: {
        id: "run_runner_process_1",
        input: { type: "message", message: "Runner process executes next queued run" },
        model: localFauxModel
      }
    });
    assert.equal(createRunResponse.statusCode, 201);
    assert.equal(createRunResponse.json().status, "worker_scheduled");

    const fetch = async (input, init) => {
      const url = new URL(input.toString());
      const response = await app.inject({
        method: init?.method ?? "GET",
        url: `${url.pathname}${url.search}`,
        payload: typeof init?.body === "string" ? JSON.parse(init.body) : undefined
      });
      return {
        ok: response.statusCode >= 200 && response.statusCode < 300,
        status: response.statusCode,
        async json() {
          return response.json();
        }
      };
    };

    const result = await runControlPlaneRunner({
      config: {
        controlPlaneBaseUrl: "http://control-plane.local",
        workerId: "worker_runner_process_1",
        poolId: "runner-product-api",
        pollIntervalMs: 0,
        requestTimeoutMs: 1_000,
        maxPolls: 1,
        stopWhenIdle: true
      },
      fetch
    });
    assert.equal(result.executed, 1);

    const readRunResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_runner_process_1" });
    assert.equal(readRunResponse.statusCode, 200);
    assert.equal(readRunResponse.json().status, "succeeded");
    assert.equal(readRunResponse.json().workerId, "worker_runner_process_1");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("runner Control Plane poller validates configuration and responses", async () => {
  assert.throws(
    () => createControlPlaneRunnerConfig({}, { workerId: "worker_process_1", pollIntervalMs: -1 }),
    RunnerControlPlaneError
  );
  assert.throws(
    () => createControlPlaneRunnerConfig({ WAGGLE_RUNNER_MAX_POLLS: "not-a-number" }, { workerId: "worker_process_1" }),
    RunnerControlPlaneError
  );

  await assert.rejects(
    runControlPlaneRunner({
      config: { workerId: "worker_process_1", maxPolls: 1, pollIntervalMs: 0, requestTimeoutMs: 1_000 },
      fetch: async () => ({
        ok: true,
        status: 200,
        async json() {
          return { status: "unknown", workerId: "worker_process_1" };
        }
      })
    }),
    RunnerControlPlaneError
  );

  await assert.rejects(
    runControlPlaneRunner({
      config: { workerId: "worker_process_1", maxPolls: 1, pollIntervalMs: 0, requestTimeoutMs: 1_000 },
      fetch: async () => ({
        ok: false,
        status: 503,
        async json() {
          return { error: "temporarily_unavailable" };
        }
      })
    }),
    (error) => error instanceof RunnerControlPlaneError && error.code === "control_plane_http_error" && error.status === 503
  );

  await assert.rejects(
    runControlPlaneRunner({
      config: { workerId: "worker_process_1", maxPolls: 1, pollIntervalMs: 0, requestTimeoutMs: 1 },
      fetch: async (_input, init) => new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      })
    }),
    (error) => error instanceof RunnerControlPlaneError && error.code === "control_plane_timeout"
  );
});
