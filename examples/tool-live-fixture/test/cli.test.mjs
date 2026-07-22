import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const cliPath = fileURLToPath(new URL("../bin/plan-retries.mjs", import.meta.url));

test.skip("extended-contract: CLI writes a plan and fails closed for invalid JSON", () => {
  const valid = spawnSync(process.execPath, [cliPath], {
    input: JSON.stringify({ items: [{ id: "a", attempt: 1, code: "HTTP_503" }], policy: { baseDelayMs: 25 } }),
    encoding: "utf8"
  });
  assert.equal(valid.status, 0, valid.stderr);
  assert.deepEqual(JSON.parse(valid.stdout), [{ id: "a", attempt: 2, retryable: true, delayMs: 25, code: "HTTP_503" }]);
  assert.equal(valid.stderr, "");

  const invalid = spawnSync(process.execPath, [cliPath], { input: "not-json", encoding: "utf8" });
  assert.notEqual(invalid.status, 0);
  assert.equal(invalid.stdout, "");
  assert.match(invalid.stderr, /invalid/i);
});
