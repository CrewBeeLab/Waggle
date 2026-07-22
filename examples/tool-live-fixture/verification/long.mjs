import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { decodeRetryPlan, encodeRetryPlan, summarizeRetryPlan } from "../src/index.mjs";
import "./standard.mjs";

const plan = [
  { id: "a", attempt: 2, retryable: true, delayMs: 50, code: "HTTP_503" },
  { id: "b", attempt: 3, retryable: false, delayMs: 100, code: "PERMANENT" }
];
const encoded = encodeRetryPlan(plan);
assert.equal(encoded, '[{"id":"a","attempt":2,"retryable":true,"delayMs":50,"code":"HTTP_503"},{"id":"b","attempt":3,"retryable":false,"delayMs":100,"code":"PERMANENT"}]');
assert.deepEqual(decodeRetryPlan(encoded), plan);
assert.throws(() => decodeRetryPlan('[{"id":"a","attempt":2,"retryable":true,"delayMs":50,"code":"HTTP_503","extra":true}]'), /unknown|key/i);
assert.throws(() => decodeRetryPlan('[{"id":"a","attempt":2,"retryable":true,"delayMs":50,"code":"HTTP_503"},{"id":"a","attempt":3,"retryable":false,"delayMs":100,"code":"PERMANENT"}]'), /duplicate/i);
assert.deepEqual(summarizeRetryPlan(plan), { total: 2, retryable: 1, exhausted: 1, maxDelayMs: 100 });
assert.deepEqual(summarizeRetryPlan([]), { total: 0, retryable: 0, exhausted: 0, maxDelayMs: 0 });

const cliPath = fileURLToPath(new URL("../bin/plan-retries.mjs", import.meta.url));
const cli = spawnSync(process.execPath, [cliPath], {
  input: JSON.stringify({ items: [{ id: "a", attempt: 1, code: "HTTP_503" }], policy: { baseDelayMs: 25 } }),
  encoding: "utf8"
});
assert.equal(cli.status, 0, cli.stderr);
assert.deepEqual(JSON.parse(cli.stdout), [{ id: "a", attempt: 2, retryable: true, delayMs: 25, code: "HTTP_503" }]);
assert.equal(cli.stderr, "");

const invalidCli = spawnSync(process.execPath, [cliPath], { input: "not-json", encoding: "utf8" });
assert.notEqual(invalidCli.status, 0);
assert.equal(invalidCli.stdout, "");
assert.match(invalidCli.stderr, /invalid/i);

process.stdout.write("WCP_TOOL_LIVE_LONG_OK\n");
