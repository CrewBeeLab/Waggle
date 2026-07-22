import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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
    assert.equal(JSON.parse(calls[0].body).filesystem.driver, "process_local");
    assert.equal(JSON.parse(calls[0].body).filesystem.placement, "desktop_local");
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

test("waggle CLI connect reads API key from file and stores only auth reference in config", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "waggle-cli-connect-file-"));
  const originalConfigHome = process.env.WAGGLE_CONFIG_HOME;
  const originalDataHome = process.env.WAGGLE_DATA_HOME;
  process.env.WAGGLE_CONFIG_HOME = join(tempRoot, "config");
  process.env.WAGGLE_DATA_HOME = join(tempRoot, "data");
  try {
    const keyPath = join(tempRoot, "zai_token");
    writeFileSync(keyPath, "sk-zai-file-test\n", "utf8");
    const { runCliMain } = await import("../dist/index.js");
    const { globalConfigPath, localAuthPath } = await import("../dist/model-config.js");

    const output = await captureCliOutput(() => runCliMain(["connect", "zai", "--api-key-file", keyPath]));
    assert.match(output, /Connected zai via local auth fallback/u);

    const configText = readFileSync(globalConfigPath(), "utf8");
    const config = JSON.parse(configText);
    assert.equal(config.model, undefined);
    assert.equal(config.provider.zai.name, "Z.ai Coding Plan");
    assert.equal(config.provider.zai.options.baseURL, "https://open.bigmodel.cn/api/coding/paas/v4");
    assert.equal(config.provider.zai.options.apiKey, "{waggle_auth:zai}");
    assert.equal(config.provider.zai.models["glm-5.2"].name, "GLM-5.2");
    assert.doesNotMatch(configText, /sk-zai-file-test/u);
    assert.match(readFileSync(localAuthPath(), "utf8"), /sk-zai-file-test/u);
  } finally {
    if (originalConfigHome === undefined) delete process.env.WAGGLE_CONFIG_HOME;
    else process.env.WAGGLE_CONFIG_HOME = originalConfigHome;
    if (originalDataHome === undefined) delete process.env.WAGGLE_DATA_HOME;
    else process.env.WAGGLE_DATA_HOME = originalDataHome;
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("waggle CLI connect reads API key from stdin", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "waggle-cli-connect-stdin-"));
  try {
    const cliPath = fileURLToPath(new URL("../dist/index.js", import.meta.url));
    const env = { ...process.env, WAGGLE_CONFIG_HOME: join(tempRoot, "config"), WAGGLE_DATA_HOME: join(tempRoot, "data") };
    const result = spawnSync(process.execPath, [cliPath, "connect", "zai", "--api-key-stdin"], { encoding: "utf8", input: "sk-zai-stdin-test\n", env });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Connected zai via local auth fallback/u);

    const configText = readFileSync(join(tempRoot, "config", "config.json"), "utf8");
    assert.doesNotMatch(configText, /sk-zai-stdin-test/u);
    assert.equal(JSON.parse(configText).provider.zai.options.apiKey, "{waggle_auth:zai}");
    assert.match(readFileSync(join(tempRoot, "data", "auth.json"), "utf8"), /sk-zai-stdin-test/u);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("waggle CLI run sends task as user message and redacted modelRequest", async () => {
  const calls = [];
  const server = createServer(async (request, response) => {
    const body = await readRequestBody(request);
    calls.push({ method: request.method, url: request.url, body });
    response.setHeader("content-type", "application/json");
    const now = "2026-06-07T00:00:00.000Z";
    if (request.method === "GET" && request.url === "/waggle/v1/projects/prj_cli_run") {
      response.end(JSON.stringify({ project: projectView("prj_cli_run", { displayName: "CLI Run" }, now) }));
      return;
    }
    if (request.method === "POST" && request.url === "/waggle/v1/runs") {
      response.statusCode = 201;
      response.end(JSON.stringify({ runId: "run_cli_created", id: "run_cli_created", status: "worker_scheduled", projectId: "prj_cli_run", agentPackageId: "sample.assistant", agentPackageVersion: "0.7.0", actorUserId: "local-cli", inputRef: "input_ref_cli", project: projectView("prj_cli_run", { displayName: "CLI Run" }, now) }));
      return;
    }
    if (request.method === "POST" && request.url === "/waggle/v1/runs/run_cli_created/execute") {
      response.end(JSON.stringify({ run: { id: "run_cli_created", status: "succeeded" } }));
      return;
    }
    if (request.method === "GET" && request.url === "/waggle/v1/runs/run_cli_created/events") {
      response.end(JSON.stringify({ events: [{ id: "evt1", runId: "run_cli_created", sequence: 1, type: "run.succeeded", timestamp: now, payload: {} }] }));
      return;
    }
    if (request.method === "GET" && request.url === "/waggle/v1/runs/run_cli_created") {
      response.end(JSON.stringify({ id: "run_cli_created", status: "succeeded" }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "not_found", method: request.method, url: request.url }));
  });
  await listen(server);
  const address = server.address();
  assert.equal(typeof address, "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const tempRoot = mkdtempSync(join(tmpdir(), "waggle-cli-run-model-"));
  const originalConfigHome = process.env.WAGGLE_CONFIG_HOME;
  const originalDataHome = process.env.WAGGLE_DATA_HOME;
  process.env.WAGGLE_CONFIG_HOME = join(tempRoot, "config");
  process.env.WAGGLE_DATA_HOME = join(tempRoot, "data");
  try {
    const { writeProviderLocalApiKey, writeUserModelSelection } = await import("../dist/model-config.js");
    writeUserModelSelection({ model: "zai/glm-5.1", smallModel: "zai/glm-5.1" });
    writeProviderLocalApiKey({ providerId: "zai", apiKey: "sk-run-test" });
    const { runCliMain } = await import("../dist/index.js");

    await captureCliOutput(() => runCliMain(["run", "Reply exactly: ok", "--project-id", "prj_cli_run", "--package", "sample.assistant", "--server", baseUrl, "--no-sidecar", "--stream", "polling", "--format", "json"]));

    const createRun = calls.find((call) => call.method === "POST" && call.url === "/waggle/v1/runs");
    assert.ok(createRun);
    const request = JSON.parse(createRun.body);
    assert.equal(request.input.message, "Reply exactly: ok");
    assert.equal(request.input.task, "Reply exactly: ok");
    assert.equal(request.modelRequest.providerId, "zai");
    assert.equal(request.modelRequest.modelId, "glm-5.1");
    assert.equal(request.modelRequest.credential.type, "inline_api_key");
    assert.equal(request.modelRequest.credential.apiKey, "sk-run-test");
    assert.equal(request.modelRequest.credential.persist, false);
  } finally {
    if (originalConfigHome === undefined) delete process.env.WAGGLE_CONFIG_HOME;
    else process.env.WAGGLE_CONFIG_HOME = originalConfigHome;
    if (originalDataHome === undefined) delete process.env.WAGGLE_DATA_HOME;
    else process.env.WAGGLE_DATA_HOME = originalDataHome;
    rmSync(tempRoot, { recursive: true, force: true });
    await close(server);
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
  return new Promise((resolve) => {
    const listenOnSafePort = () => server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (typeof address === "object" && address !== null && fetchBlockedPorts.has(address.port)) {
        server.close(listenOnSafePort);
        return;
      }
      resolve();
    });
    listenOnSafePort();
  });
}

const fetchBlockedPorts = new Set([6000, 6665, 6666, 6667, 6668, 6669]);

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
