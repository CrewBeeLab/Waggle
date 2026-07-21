import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { modelListEndpoint, probeModelEndpoint } from "../scripts/model-endpoint-smoke.mjs";

test("model endpoint smoke treats bounded auth response as reachable without reading provider body", async () => {
  let requestedPath;
  const server = createServer((request, response) => {
    requestedPath = request.url;
    response.writeHead(401, { "content-type": "application/json", authorization: "Bearer SHOULD_NOT_ESCAPE" });
    response.end('{"error":"SECRET_PROVIDER_BODY"}');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(typeof address === "object" && address !== null);
    const result = await probeModelEndpoint(`http://127.0.0.1:${address.port}/api/paas/v4`, { timeoutMs: 2_000 });
    assert.equal(requestedPath, "/api/paas/v4/models");
    assert.deepEqual(result, { reachable: true, classification: "authentication_required", status: 401, endpointOrigin: `http://127.0.0.1:${address.port}` });
    assert.equal(JSON.stringify(result).includes("SECRET_PROVIDER_BODY"), false);
    assert.equal(JSON.stringify(result).includes("SHOULD_NOT_ESCAPE"), false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error === undefined ? resolve() : reject(error)));
  }
});

test("model endpoint smoke separates connection failures and rejects unsafe endpoint URLs", async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(typeof address === "object" && address !== null);
  await new Promise((resolve, reject) => server.close((error) => error === undefined ? resolve() : reject(error)));
  const result = await probeModelEndpoint(`http://127.0.0.1:${address.port}/v1`, { timeoutMs: 500 });
  assert.equal(result.reachable, false);
  assert.equal(result.classification, "connection_failed");
  assert.equal(result.transportCode, "ECONNREFUSED");
  assert.throws(() => modelListEndpoint("https://user:secret@example.com/v1?token=secret"), /must not contain credentials/);
  assert.throws(() => modelListEndpoint("http://example.com/v1"), /requires HTTPS/);
});
