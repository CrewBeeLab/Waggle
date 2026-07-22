import assert from "node:assert/strict";
import { delayForAttempt, normalizeRetryPolicy, parseRetryAfter, planRetryBatch } from "../src/index.mjs";

const rawPolicy = {
  maxAttempts: 12,
  baseDelayMs: 500,
  maxDelayMs: 1_200,
  retryableCodes: [" HTTP_503 ", "", "HTTP_429", "HTTP_503"]
};
const policySnapshot = structuredClone(rawPolicy);
const policy = normalizeRetryPolicy(rawPolicy);
assert.deepEqual(rawPolicy, policySnapshot);
assert.deepEqual(policy, {
  maxAttempts: 8,
  baseDelayMs: 500,
  maxDelayMs: 1_200,
  retryableCodes: ["HTTP_503", "HTTP_429"]
});
assert.equal(delayForAttempt(policy, 1), 0);
assert.equal(delayForAttempt(policy, 2), 500);
assert.equal(delayForAttempt(policy, 4), 1_200);

const now = Date.parse("2026-07-22T00:00:00.000Z");
assert.equal(parseRetryAfter("1.75", now), 1_750);
assert.equal(parseRetryAfter("Wed, 22 Jul 2026 00:00:03 GMT", now), 3_000);
assert.equal(parseRetryAfter("-1", now), undefined);
assert.equal(parseRetryAfter("invalid", now), undefined);

const items = [
  { id: "first", attempt: 1, code: "HTTP_503", retryAfter: "9" },
  { id: "second", attempt: 2, code: "PERMANENT" }
];
const itemsSnapshot = structuredClone(items);
const plan = planRetryBatch(items, policy, now);
assert.deepEqual(items, itemsSnapshot);
assert.deepEqual(plan, [
  { id: "first", attempt: 2, retryable: true, delayMs: 1_200, code: "HTTP_503" },
  { id: "second", attempt: 3, retryable: false, delayMs: 1_000, code: "PERMANENT" }
]);
assert.throws(() => planRetryBatch([
  { id: "duplicate", attempt: 1, code: "HTTP_503" },
  { id: "duplicate", attempt: 1, code: "HTTP_503" }
], policy, now), /duplicate/i);
assert.throws(() => planRetryBatch([{ id: "", attempt: 1, code: "HTTP_503" }], policy, now), /id/i);

process.stdout.write("WCP_TOOL_LIVE_STANDARD_OK\n");
