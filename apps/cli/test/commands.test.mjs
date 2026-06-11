import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("waggle CLI project, sessions, and evidence commands use HTTP client surface", async () => {
  const calls = [];
  const server = createServer(async (request, response) => {
    const body = await readRequestBody(request);
    calls.push({ method: request.method, url: request.url, body });
    response.setHeader("content-type", "application/json");
    const now = "2026-06-07T00:00:00.000Z";
    if (request.method === "POST" && request.url === "/waggle/v1/projects") {
      const input = JSON.parse(body);
      response.statusCode = 201;
      response.end(JSON.stringify({ project: projectView("prj_cli_create", input, now) }));
      return;
    }
    if (request.method === "POST" && request.url === "/waggle/v1/projects:upsert") {
      const input = JSON.parse(body);
      response.end(JSON.stringify({ status: "created", project: projectView("prj_cli_upsert", input, now) }));
      return;
    }
    if (request.method === "GET" && request.url === "/waggle/v1/projects/prj_cli/sessions") {
      response.end(JSON.stringify({ projectId: "prj_cli", sessions: [{ sessionId: "session_cli_1", id: "session_cli_1", projectId: "prj_cli", actorUserId: "cli", packageRef: { id: "sample.assistant", version: "0.7.0" }, status: "active", environmentId: "env_cli", createdAt: now, updatedAt: now }] }));
      return;
    }
    if (request.method === "GET" && request.url === "/waggle/v1/runs/run_cli/evidence") {
      response.end(JSON.stringify({ run: { runId: "run_cli", status: "succeeded" }, workspaceOperations: [], artifacts: [], diff: { changedFiles: [] }, redaction: { secretsIncluded: false } }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not_found", method: request.method, url: request.url }));
  });
  await listen(server);
  const address = server.address();
  assert.equal(typeof address, "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const { runCliMain } = await import("../dist/index.js");
  const projectRoot = mkdtempSync(join(tmpdir(), "waggle-cli-project-"));
  try {
    const create = await captureCliOutput(() => runCliMain(["project", "create", projectRoot, "--server", baseUrl, "--no-sidecar", "--format", "json"]));
    assert.equal(JSON.parse(create).project.projectId, "prj_cli_create");

    const upsert = await captureCliOutput(() => runCliMain(["project", "upsert", "--template", "product-provider-default", "--external-ref", "external:cli", "--external-provider", "cli-test", "--server", baseUrl, "--no-sidecar", "--format", "json"]));
    assert.equal(JSON.parse(upsert).project.projectId, "prj_cli_upsert");

    const sessions = await captureCliOutput(() => runCliMain(["sessions", "list", "--project-id", "prj_cli", "--server", baseUrl, "--no-sidecar", "--format", "json"]));
    assert.equal(JSON.parse(sessions).sessions[0].id, "session_cli_1");
    assert.equal("workspaceId" in JSON.parse(sessions).sessions[0], false);

    const evidence = await captureCliOutput(() => runCliMain(["evidence", "run_cli", "--server", baseUrl, "--no-sidecar", "--format", "json"]));
    assert.equal(JSON.parse(evidence).run.runId, "run_cli");

    assert.deepEqual(calls.map((call) => `${call.method} ${call.url}`), [
      "POST /waggle/v1/projects",
      "POST /waggle/v1/projects:upsert",
      "GET /waggle/v1/projects/prj_cli/sessions",
      "GET /waggle/v1/runs/run_cli/evidence"
    ]);
    assert.equal(JSON.parse(calls[0].body).filesystem.driver, "host_local");
    assert.equal(JSON.parse(calls[0].body).templateId, "desktop-default");
    assert.equal(JSON.parse(calls[1].body).templateId, "product-provider-default");
    assert.equal("kind" in JSON.parse(calls[0].body), false);
    assert.equal("source" in JSON.parse(calls[0].body), false);
  } finally {
    rmSync(projectRoot, { recursive: true, force: true });
    await close(server);
  }
});

test("waggle CLI local auth fallback resolves to run-scoped inline model credential", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "waggle-cli-model-auth-"));
  const originalConfigHome = process.env.WAGGLE_CONFIG_HOME;
  const originalDataHome = process.env.WAGGLE_DATA_HOME;
  process.env.WAGGLE_CONFIG_HOME = join(tempRoot, "config");
  process.env.WAGGLE_DATA_HOME = join(tempRoot, "data");
  try {
    const { writeProviderLocalApiKey, writeUserModelSelection, readResolvedCliModelConfig, globalConfigPath, localAuthPath } = await import("../dist/model-config.js");
    writeUserModelSelection({ model: "openrouter/openai/gpt-5.5", smallModel: "openrouter/openai/gpt-5.5-mini" });
    writeProviderLocalApiKey({ providerId: "openrouter", apiKey: "sk-local-auth-test", baseURL: "https://openrouter.ai/api/v1" });

    const resolved = readResolvedCliModelConfig(tempRoot);
    assert.deepEqual(resolved.modelRequest, {
      providerId: "openrouter",
      modelId: "openai/gpt-5.5",
      smallModelId: "openai/gpt-5.5-mini",
      baseUrl: "https://openrouter.ai/api/v1",
      credential: { type: "inline_api_key", apiKey: "sk-local-auth-test", persist: false },
      reason: "waggle_desktop_config"
    });
    assert.match(readFileSync(globalConfigPath(), "utf8"), /\{waggle_auth:openrouter\}/u);
    assert.doesNotMatch(readFileSync(globalConfigPath(), "utf8"), /sk-local-auth-test/u);
    assert.match(readFileSync(localAuthPath(), "utf8"), /sk-local-auth-test/u);
  } finally {
    if (originalConfigHome === undefined) delete process.env.WAGGLE_CONFIG_HOME;
    else process.env.WAGGLE_CONFIG_HOME = originalConfigHome;
    if (originalDataHome === undefined) delete process.env.WAGGLE_DATA_HOME;
    else process.env.WAGGLE_DATA_HOME = originalDataHome;
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

function projectView(projectId, input, now) {
  return { projectId, displayName: input.displayName, status: "active", ...(input.external === undefined ? {} : { external: input.external }), metadata: { createdFromTemplate: input.templateId }, createdAt: now, updatedAt: now };
}

async function readRequestBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

async function captureCliOutput(run) {
  const originalLog = console.log;
  const lines = [];
  console.log = (value = "") => lines.push(String(value));
  try {
    await run();
  } finally {
    console.log = originalLog;
  }
  return lines.join("\n");
}
