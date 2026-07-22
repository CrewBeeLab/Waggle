import assert from "node:assert/strict";
import { test } from "node:test";
import * as api from "../src/index.mjs";

test("public index exposes the existing retry planner", () => {
  assert.equal(typeof api.normalizeRetryPolicy, "function");
  assert.equal(typeof api.delayForAttempt, "function");
  assert.equal(typeof api.planRetryBatch, "function");
});

test.skip("contract: public index exports Retry-After parsing", () => {
  assert.equal(typeof api.parseRetryAfter, "function");
});

test.skip("extended-contract: public index exports codec and summary", () => {
  assert.equal(typeof api.encodeRetryPlan, "function");
  assert.equal(typeof api.decodeRetryPlan, "function");
  assert.equal(typeof api.summarizeRetryPlan, "function");
});
