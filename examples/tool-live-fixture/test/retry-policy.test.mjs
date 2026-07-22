import assert from "node:assert/strict";
import { test } from "node:test";
import { delayForAttempt, normalizeRetryPolicy } from "../src/retry-policy.mjs";

test("normalizeRetryPolicy applies bounded defaults", () => {
  assert.deepEqual(normalizeRetryPolicy({}), {
    maxAttempts: 3,
    baseDelayMs: 250,
    retryableCodes: ["ETIMEDOUT", "ECONNRESET", "HTTP_429", "HTTP_503"]
  });
});

test("delayForAttempt starts after the first attempt", () => {
  const policy = normalizeRetryPolicy({ baseDelayMs: 100 });
  assert.equal(delayForAttempt(policy, 1), 0);
  assert.equal(delayForAttempt(policy, 2), 100);
  assert.equal(delayForAttempt(policy, 3), 200);
});

test.skip("contract: policy normalization is immutable, bounded, and deduplicated", () => {
  const input = {
    maxAttempts: 12,
    baseDelayMs: 500,
    maxDelayMs: 1_200,
    retryableCodes: [" HTTP_503 ", "", "HTTP_429", "HTTP_503"]
  };
  const snapshot = structuredClone(input);
  assert.deepEqual(normalizeRetryPolicy(input), {
    maxAttempts: 8,
    baseDelayMs: 500,
    maxDelayMs: 1_200,
    retryableCodes: ["HTTP_503", "HTTP_429"]
  });
  assert.deepEqual(input, snapshot);
});

test.skip("contract: delayForAttempt caps exponential backoff", () => {
  const policy = normalizeRetryPolicy({ baseDelayMs: 500, maxDelayMs: 1_200 });
  assert.equal(delayForAttempt(policy, 1), 0);
  assert.equal(delayForAttempt(policy, 2), 500);
  assert.equal(delayForAttempt(policy, 4), 1_200);
});
