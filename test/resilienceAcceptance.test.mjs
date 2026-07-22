import assert from "node:assert/strict";
import { test } from "node:test";
import { loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/config.js";
import {
  assertPrivacySafeResilienceReport,
  classifyResilienceRequest,
  createExpiredAttentionCursor,
  parseOutageDurations,
  sequenceSummary
} from "../scripts/resilience-acceptance-support.mjs";

test("resilience acceptance runtime is explicit and development-only", () => {
  const enabled = loadControlPlaneConfigFromEnv({
    WAGGLE_DEPLOYMENT_ENV: "development",
    WAGGLE_PROFILE: "developer-lite",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_ACCEPTANCE_RUNTIME_ADAPTER: "local-mock"
  });
  assert.equal(enabled.runtime.acceptanceAdapter, "local-mock");
  assert.equal(loadControlPlaneConfigFromEnv({ WAGGLE_PROFILE: "developer-lite" }).runtime.acceptanceAdapter, undefined);
  assert.throws(() => loadControlPlaneConfigFromEnv({
    WAGGLE_DEPLOYMENT_ENV: "release",
    WAGGLE_PROFILE: "server",
    WAGGLE_ACCEPTANCE_RUNTIME_ADAPTER: "local-mock"
  }), /restricted to explicit development/u);
  assert.throws(() => loadControlPlaneConfigFromEnv({
    WAGGLE_DEPLOYMENT_ENV: "development",
    WAGGLE_PROFILE: "developer-lite",
    WAGGLE_ACCEPTANCE_RUNTIME_ADAPTER: "unknown"
  }), /Unsupported acceptance runtime adapter/u);
});

test("resilience outage plan and proxy route scope stay bounded", () => {
  assert.deepEqual(parseOutageDurations(), [60, 120, 180, 300]);
  assert.deepEqual(parseOutageDurations("1,2,3,5"), [1, 2, 3, 5]);
  assert.throws(() => parseOutageDurations("0,2"));
  assert.throws(() => parseOutageDurations("601"));
  assert.equal(classifyResilienceRequest("GET", "/waggle/v1/attention"), "attention");
  assert.equal(classifyResilienceRequest("GET", "/waggle/v1/active-tasks"), "active_tasks");
  assert.equal(classifyResilienceRequest("GET", "/waggle/v1/runs/opaque/events"), "events");
  assert.equal(classifyResilienceRequest("GET", "/waggle/v1/runs/opaque/events:stream"), "events");
  assert.equal(classifyResilienceRequest("POST", "/waggle/v1/runs/opaque/execute"), "mutation");
  assert.equal(classifyResilienceRequest("GET", "/waggle/v1/health"), undefined);
});

test("resilience helpers create a prior valid cursor and privacy-safe aggregates", () => {
  const earliest = Buffer.from(JSON.stringify({ v: 1, t: "2026-07-22T01:00:00.000Z", e: "opaque" }), "utf8").toString("base64url");
  const expired = JSON.parse(Buffer.from(createExpiredAttentionCursor(earliest), "base64url").toString("utf8"));
  assert.equal(expired.t, "2026-07-22T00:59:59.999Z");
  assert.deepEqual(sequenceSummary([{ sequence: 1 }, { sequence: 2 }, { sequence: 2 }, { sequence: 4 }]), { count: 4, duplicateCount: 1, gapCount: 1, maximum: 4 });
  assert.doesNotThrow(() => assertPrivacySafeResilienceReport({ accepted: true, outageBuckets: [{ durationSeconds: 60, status503: 10 }], terminalCount: 1 }));
  assert.throws(() => assertPrivacySafeResilienceReport({ accepted: false, runId: "secret" }), /privacy-unsafe/u);
  assert.throws(() => assertPrivacySafeResilienceReport({ accepted: false, detail: "ZAI_API_KEY" }), /privacy-unsafe/u);
});
