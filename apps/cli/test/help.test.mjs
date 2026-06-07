import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("waggle CLI help documents HTTP-first local mode", () => {
  const cliPath = fileURLToPath(new URL("../dist/index.js", import.meta.url));
  const result = spawnSync(process.execPath, [cliPath, "help"], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /waggle <command>/);
  assert.match(result.stdout, /HTTP-first/);
  assert.match(result.stdout, /not embedded fetch/);
  assert.match(result.stdout, /--non-interactive/);
  assert.match(result.stdout, /--auto-deny/);
  assert.match(result.stdout, /waggle project create/);
  assert.match(result.stdout, /waggle project upsert/);
  assert.match(result.stdout, /waggle sessions list/);
  assert.match(result.stdout, /waggle evidence <runId>/);
  assert.match(result.stdout, /--external-ref/);
});
