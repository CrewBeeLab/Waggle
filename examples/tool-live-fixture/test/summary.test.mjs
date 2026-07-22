import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeRetryPlan } from "../src/summary.mjs";

test("summary reports total entries", () => {
  assert.deepEqual(summarizeRetryPlan([{ retryable: true }]), { total: 1 });
});

test.skip("extended-contract: summary reports retryability and maximum delay", () => {
  const plan = [
    { id: "a", attempt: 2, retryable: true, delayMs: 50, code: "HTTP_503" },
    { id: "b", attempt: 3, retryable: false, delayMs: 100, code: "PERMANENT" }
  ];
  const snapshot = structuredClone(plan);
  assert.deepEqual(summarizeRetryPlan(plan), { total: 2, retryable: 1, exhausted: 1, maxDelayMs: 100 });
  assert.deepEqual(summarizeRetryPlan([]), { total: 0, retryable: 0, exhausted: 0, maxDelayMs: 0 });
  assert.deepEqual(plan, snapshot);
});
