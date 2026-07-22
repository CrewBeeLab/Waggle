import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeRetryPlan, encodeRetryPlan } from "../src/plan-codec.mjs";

test("plan codec currently round trips JSON", () => {
  const plan = [{ id: "a", attempt: 2, retryable: true, delayMs: 50, code: "HTTP_503" }];
  assert.deepEqual(decodeRetryPlan(encodeRetryPlan(plan)), plan);
});

test.skip("extended-contract: codec is stable and rejects unknown or duplicate entries", () => {
  const plan = [
    { id: "a", attempt: 2, retryable: true, delayMs: 50, code: "HTTP_503" },
    { id: "b", attempt: 3, retryable: false, delayMs: 100, code: "PERMANENT" }
  ];
  assert.equal(encodeRetryPlan(plan), '[{"id":"a","attempt":2,"retryable":true,"delayMs":50,"code":"HTTP_503"},{"id":"b","attempt":3,"retryable":false,"delayMs":100,"code":"PERMANENT"}]');
  assert.deepEqual(decodeRetryPlan(encodeRetryPlan(plan)), plan);
  assert.throws(() => decodeRetryPlan('[{"id":"a","attempt":2,"retryable":true,"delayMs":50,"code":"HTTP_503","extra":true}]'), /unknown|key/i);
  assert.throws(() => decodeRetryPlan('[{"id":"a","attempt":2,"retryable":true,"delayMs":50,"code":"HTTP_503"},{"id":"a","attempt":3,"retryable":false,"delayMs":100,"code":"PERMANENT"}]'), /duplicate/i);
});
