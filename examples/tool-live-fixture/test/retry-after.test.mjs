import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRetryAfter } from "../src/retry-after.mjs";

test("parseRetryAfter rejects absent values", () => {
  assert.equal(parseRetryAfter(undefined, 0), undefined);
  assert.equal(parseRetryAfter("", 0), undefined);
});

test.skip("contract: parseRetryAfter accepts delta-seconds and HTTP dates", () => {
  const now = Date.parse("2026-07-22T00:00:00.000Z");
  assert.equal(parseRetryAfter("1.75", now), 1_750);
  assert.equal(parseRetryAfter("Wed, 22 Jul 2026 00:00:03 GMT", now), 3_000);
  assert.equal(parseRetryAfter("-1", now), undefined);
  assert.equal(parseRetryAfter("invalid", now), undefined);
});
