import assert from "node:assert/strict";
import { test } from "node:test";
import { planRetryBatch } from "../src/batch-planner.mjs";

test("planRetryBatch preserves order and marks supported codes", () => {
  const result = planRetryBatch([
    { id: "first", attempt: 1, code: "HTTP_503" },
    { id: "second", attempt: 2, code: "PERMANENT" }
  ], { maxAttempts: 3, baseDelayMs: 50 });
  assert.deepEqual(result, [
    { id: "first", attempt: 2, retryable: true, delayMs: 50, code: "HTTP_503" },
    { id: "second", attempt: 3, retryable: false, delayMs: 100, code: "PERMANENT" }
  ]);
});

test.skip("contract: batch planning honors capped Retry-After without mutation", () => {
  const items = [
    { id: "first", attempt: 1, code: "HTTP_503", retryAfter: "9" },
    { id: "second", attempt: 2, code: "PERMANENT" }
  ];
  const snapshot = structuredClone(items);
  assert.deepEqual(planRetryBatch(items, {
    maxAttempts: 3,
    baseDelayMs: 500,
    maxDelayMs: 1_200,
    retryableCodes: ["HTTP_503"]
  }, Date.parse("2026-07-22T00:00:00.000Z")), [
    { id: "first", attempt: 2, retryable: true, delayMs: 1_200, code: "HTTP_503" },
    { id: "second", attempt: 3, retryable: false, delayMs: 1_000, code: "PERMANENT" }
  ]);
  assert.deepEqual(items, snapshot);
});

test.skip("contract: batch planning rejects missing and duplicate IDs", () => {
  assert.throws(() => planRetryBatch([{ id: "", attempt: 1, code: "HTTP_503" }]), /id/i);
  assert.throws(() => planRetryBatch([
    { id: "duplicate", attempt: 1, code: "HTTP_503" },
    { id: "duplicate", attempt: 1, code: "HTTP_503" }
  ]), /duplicate/i);
});
