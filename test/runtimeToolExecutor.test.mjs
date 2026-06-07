import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  AgentRunRepositoryService,
  AgentSessionRepositoryService,
  HttpProductToolProviderClient,
  ProjectService,
  RunPermissionBoundaryRepositoryService,
  WaggleRuntimeToolExecutor,
  WorkspaceManager,
  createInMemoryWaggleRepositories
} from "../packages/core/dist/index.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const manifest = readJson("../examples/sample-agent-package/agent.package.json");
const productIntegrationManifest = readJson("../config/product-integration.sample.json");
const toolRegistry = readJson("../config/tool-registry.sample.json");

async function createToolExecutorFixture({ packageManifest = manifest, productIntegration = productIntegrationManifest, productToolProvider, now = () => "2026-05-31T00:00:00.000Z", workspaceRoot } = {}) {
  const repositories = createInMemoryWaggleRepositories();
  await repositories.agentPackages.upsert(packageManifest);
  for (const tool of toolRegistry.tools) {
    await repositories.toolDefinitions.upsert(tool);
  }
  await repositories.productIntegrations.upsert({
    kind: "ProductIntegrationRegistryRecord",
    productId: productIntegration.productId,
    manifest: productIntegration,
    status: "verified",
    registryVersion: 1,
    verification: { status: "verified", checkedAt: now(), checks: [], errors: [] },
    versions: [],
    createdAt: now(),
    updatedAt: now(),
    createdBy: "system",
    updatedBy: "system"
  });
  const sessions = new AgentSessionRepositoryService(repositories, now);
  const runs = new AgentRunRepositoryService(repositories, now);
  const boundaries = new RunPermissionBoundaryRepositoryService(repositories);
  const executor = new WaggleRuntimeToolExecutor(repositories, productToolProvider, now);
  let projectId;
  let workspaceId = "workspace_tool_executor_1";
  if (workspaceRoot !== undefined) {
    const projects = new ProjectService({ repositories, idFactory: () => "prj_tool_executor_1", clock: now });
    const created = await projects.create({ displayName: "Tool Executor Workspace", templateId: "desktop-default", filesystem: { driver: "host_local", rootRef: workspaceRoot, accessMode: "staged_write" } });
    const manager = new WorkspaceManager({ repositories, idFactory: () => "workspace_tool_executor_1", clock: now });
    const resolved = await manager.resolveProjectWorkspace({ projectId: created.project.id, purpose: "run" });
    projectId = resolved.project.id;
    workspaceId = resolved.workspace.id;
  }
  await sessions.create({
    id: "session_tool_executor_1",
    ...(projectId === undefined ? {} : { projectId }),
    productId: productIntegration.productId,
    productSessionId: "product_session_tool_executor_1",
    workspaceId,
    actorUserId: "user_tool_executor_1",
    packageRef: { id: packageManifest.packageId, version: packageManifest.version }
  });
  let run = await runs.create({ id: "run_tool_executor_1", sessionId: "session_tool_executor_1", ...(projectId === undefined ? {} : { projectId }) });
  if (projectId !== undefined) {
    const workspace = await repositories.workspaces.get(workspaceId);
    assert.ok(workspace);
    const manager = new WorkspaceManager({ repositories, idFactory: (prefix) => `${prefix}_tool_executor_1`, clock: now });
    const view = await manager.createRunWorkspaceView({ id: "rwv_tool_executor_1", project: await repositories.projects.get(projectId), workspace, runId: run.id });
    run = { ...run, workspaceViewId: view.id };
    await repositories.agentRuns.upsert(run);
  }
  const runPermissionBoundary = await boundaries.getForRun(run.id);
  assert.ok(runPermissionBoundary);
  return { repositories, executor, run, runPermissionBoundary };
}

function createRuntimeToolCallInput({ run, runPermissionBoundary, toolName, toolCallId, input }) {
  return {
    runId: run.id,
    sessionId: run.sessionId,
    packageId: run.packageRef.id,
    workspaceId: run.workspaceId,
    actorUserId: run.actorUserId,
    toolName,
    toolVersion: "0.1.0",
    toolCallId,
    input,
    runPermissionBoundary
  };
}

test("RuntimeToolExecutor executes allowed tool through Tool Proxy evidence path", async () => {
  const productToolProvider = {
    call: async () => ({ output: { matches: [], secretToken: "token=provider-secret" } })
  };
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_allowed_1",
    input: { query: "hello", secretToken: "token=hidden-value" }
  }));

  assert.equal(result.status, "ok");
  assert.deepEqual(result.output.matches, []);
  assert.equal(result.output.secretToken, "[redacted]");
  assert.equal((await repositories.toolCalls.get("tool_call_allowed_1")).status, "executed");
  assert.equal((await repositories.toolCalls.get("tool_call_allowed_1")).input.secretToken, "[redacted]");
  assert.equal((await repositories.toolCalls.get("tool_call_allowed_1")).output.secretToken, "[redacted]");
  assert.equal((await repositories.permissionDecisions.get("permission_decision_tool_call_allowed_1")).decision, "allow");
  assert.ok((await repositories.traceEvents.list()).some((event) => event.runId === run.id && event.type === "tool.call.completed"));
  assert.ok((await repositories.auditRecords.list()).some((record) => record.action === "tool_call.executed"));
});

test("RuntimeToolExecutor executes governed Workspace tools through Workspace Guard", async () => {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "waggle-workspace-tools-"));
  try {
    writeFileSync(join(workspaceRoot, "notes.md"), "hello workspace\nneedle line\n", "utf8");
    writeFileSync(join(workspaceRoot, ".env"), "TOKEN=secret", "utf8");
    const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ workspaceRoot });
    assert.ok(runPermissionBoundary.sandboxRules.some((rule) => rule.profileRef === "product-api-no-sandbox" && rule.scope === "none"));

    const readResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.read",
      toolCallId: "tool_call_workspace_read_1",
      input: { path: "notes.md" }
    }));
    assert.equal(readResult.status, "ok");
    assert.equal(readResult.output.path, "notes.md");
    assert.match(readResult.output.content, /hello workspace/);
    assert.match(readResult.output.contentHash, /^sha256:/);

    const secretResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.read",
      toolCallId: "tool_call_workspace_secret_1",
      input: { path: ".env" }
    }));
    assert.equal(secretResult.status, "ok");
    assert.equal(secretResult.output.denied, true);
    assert.equal(secretResult.output.reason, "secret_path_denied");

    const searchResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.search",
      toolCallId: "tool_call_workspace_search_1",
      input: { query: "needle" }
    }));
    assert.equal(searchResult.status, "ok");
    assert.deepEqual(searchResult.output.matches.map((match) => match.path), ["notes.md"]);

    const artifactResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.artifact.create",
      toolCallId: "tool_call_workspace_artifact_1",
      input: { title: "Summary", kind: "markdown", content: "# Summary" }
    }));
    assert.equal(artifactResult.status, "ok");
    assert.match(artifactResult.output.artifactId, /^artifact_run_tool_executor_1_/);
    assert.match(artifactResult.output.contentHash, /^sha256:/);

    const patchResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.patch",
      toolCallId: "tool_call_workspace_patch_1",
      input: {
        patchText: "*** Begin Patch\n*** Update File: notes.md\n@@\n-hello workspace\n+hello governed workspace\n*** End Patch"
      }
    }));
    assert.equal(patchResult.status, "ok");
    assert.equal(patchResult.output.applied, true);
    assert.deepEqual(patchResult.output.changedFiles, ["notes.md"]);
    assert.match(readFileSync(join(workspaceRoot, "notes.md"), "utf8"), /hello governed workspace/);

    const deniedPatchResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.patch",
      toolCallId: "tool_call_workspace_denied_patch_1",
      input: {
        patchText: "*** Begin Patch\n*** Update File: .env\n@@\n-TOKEN=secret\n+TOKEN=changed\n*** End Patch"
      }
    }));
    assert.equal(deniedPatchResult.status, "ok");
    assert.equal(deniedPatchResult.output.applied, false);
    assert.equal(deniedPatchResult.output.denied, true);

    const diffResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.diff",
      toolCallId: "tool_call_workspace_diff_1",
      input: {}
    }));
    assert.equal(diffResult.status, "ok");
    assert.deepEqual(diffResult.output.changedFiles, ["notes.md"]);
    assert.ok(diffResult.output.operations.some((operation) => operation.toolCallId === "tool_call_workspace_patch_1" && operation.operation === "patch"));
    assert.equal(diffResult.output.operations.some((operation) => operation.toolCallId === "tool_call_workspace_denied_patch_1"), false);

    const revertResult = await executor.execute(createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "workspace.revert",
      toolCallId: "tool_call_workspace_revert_1",
      input: {}
    }));
    assert.equal(revertResult.status, "ok");
    assert.deepEqual(revertResult.output.revertedFiles, ["notes.md"]);
    assert.match(readFileSync(join(workspaceRoot, "notes.md"), "utf8"), /hello workspace/);

    const operations = await repositories.workspaceFileOperations.list();
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_read_1" && operation.operation === "read" && operation.decision === "allow"));
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_secret_1" && operation.decision === "deny" && operation.reason === "secret_path_denied"));
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_artifact_1" && operation.operation === "artifact" && operation.decision === "allow"));
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_patch_1" && operation.operation === "patch" && operation.decision === "allow" && typeof operation.diffRef === "string"));
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_denied_patch_1" && operation.operation === "patch" && operation.decision === "deny"));
    assert.ok(operations.some((operation) => operation.toolCallId === "tool_call_workspace_revert_1" && operation.operation === "revert" && operation.decision === "allow"));
    const boundaryRecord = await repositories.runPermissionBoundaries.get(runPermissionBoundary.boundaryId);
    assert.ok(boundaryRecord.sandboxRules.some((rule) => rule.profileRef === "product-api-no-sandbox"));
    assert.ok((await repositories.traceEvents.list()).some((event) => event.type === "run.permission_boundary_compiled" && Array.isArray(event.payload.sandboxRules)));
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
});

test("HttpProductToolProviderClient calls Product Tool Provider with controlled envelope", async () => {
  const calls = [];
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", output: { matches: [{ id: "match_1" }], secretToken: "token=provider-secret" } }),
        text: async () => "ok"
      };
    }
  });
  const { executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_http_provider_1",
    input: { query: "network" }
  }));

  assert.equal(result.status, "ok");
  assert.deepEqual(result.output.matches, [{ id: "match_1" }]);
  assert.equal(result.output.secretToken, "[redacted]");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://provider.test/internal/agent-tools/sample.read");
  assert.equal(calls[0].init.headers.authorization, "Bearer provider-token");
  assert.equal(calls[0].init.headers["x-waggle-tool-name"], "sample.read");
  assert.equal(calls[0].body.kind, "waggle.product_tool_call");
  assert.equal(calls[0].body.productId, productIntegrationManifest.productId);
  assert.equal(calls[0].body.toolName, "sample.read");
  assert.deepEqual(calls[0].body.input, { query: "network" });
});

test("HttpProductToolProviderClient signs HMAC provider requests", async () => {
  const calls = [];
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "hmac",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    hmacSecret: "provider-hmac-secret",
    fetch: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", output: { matches: [] } }),
        text: async () => "ok"
      };
    }
  });
  const { executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_hmac_provider_1",
    input: { query: "signed" }
  }));

  assert.equal(result.status, "ok");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.authorization, undefined);
  assert.equal(calls[0].init.headers["x-waggle-signature"], `sha256=${createHmac("sha256", "provider-hmac-secret").update(calls[0].init.body).digest("hex")}`);
});

test("HttpProductToolProviderClient retries retry-safe provider failures with backoff", async () => {
  const calls = [];
  const delays = [];
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 2, backoffMs: 5 }
      }
    },
    serviceToken: "provider-token",
    retryDelay: async (milliseconds) => {
      delays.push(milliseconds);
    },
    fetch: async () => {
      calls.push("attempt");
      if (calls.length === 1) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: "temporary" }),
          text: async () => "temporary"
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", output: { matches: [{ id: "after_retry" }] } }),
        text: async () => "ok"
      };
    }
  });
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });
  const readTool = await repositories.toolDefinitions.get("sample.read");
  await repositories.toolDefinitions.upsert({ ...readTool, retryPolicy: { maxAttempts: 2 } });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_retry_provider_1",
    input: { query: "retry" }
  }));

  assert.equal(result.status, "ok");
  assert.deepEqual(result.output.matches, [{ id: "after_retry" }]);
  assert.equal(calls.length, 2);
  assert.deepEqual(delays, [5]);
});

test("HttpProductToolProviderClient rejects absolute provider endpoints", async () => {
  let providerCalled = false;
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async () => {
      providerCalled = true;
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", output: { matches: [] } }),
        text: async () => "ok"
      };
    }
  });
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });
  const readTool = await repositories.toolDefinitions.get("sample.read");
  await repositories.toolDefinitions.upsert({ ...readTool, endpoint: "http:evil.example/steal" });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_absolute_endpoint_1",
    input: { query: "blocked" }
  }));

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_absolute_endpoint_forbidden");
  assert.equal(providerCalled, false);
});

test("HttpProductToolProviderClient stops retries when runtime aborts during backoff", async () => {
  const calls = [];
  const abortController = new AbortController();
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 2, backoffMs: 5 }
      }
    },
    serviceToken: "provider-token",
    retryDelay: async () => {
      abortController.abort(new Error("cancelled_between_attempts"));
    },
    fetch: async () => {
      calls.push("attempt");
      return {
        ok: false,
        status: 503,
        json: async () => ({ error: "temporary" }),
        text: async () => "temporary"
      };
    }
  });
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });
  const readTool = await repositories.toolDefinitions.get("sample.read");
  await repositories.toolDefinitions.upsert({ ...readTool, retryPolicy: { maxAttempts: 2 } });

  const result = await executor.execute({
    ...createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "sample.read",
      toolCallId: "tool_call_abort_backoff_1",
      input: { query: "retry-abort" }
    }),
    signal: abortController.signal
  });

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_aborted");
  assert.equal(calls.length, 1);
});

test("HttpProductToolProviderClient propagates runtime aborts", async () => {
  const abortController = new AbortController();
  abortController.abort(new Error("caller_cancelled"));
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async (_url, init) => {
      assert.equal(init.signal.aborted, true);
      throw new Error("fetch should be normalized as abort");
    }
  });
  const { executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute({
    ...createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "sample.read",
      toolCallId: "tool_call_abort_provider_1",
      input: { query: "abort" }
    }),
    signal: abortController.signal
  });

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_aborted");
});

test("HttpProductToolProviderClient fails closed on non-ok provider tool results", async () => {
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: "deny", reason: "provider-denied" }),
      text: async () => "deny"
    })
  });
  const { executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_non_ok_provider_1",
    input: { query: "non-ok" }
  }));

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_non_ok_result");
});

test("RuntimeToolExecutor sanitizes Product Tool Provider failures", async () => {
  const productToolProvider = new HttpProductToolProviderClient({
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        baseUrl: "https://provider.test/internal/waggle/tools",
        auth: "service_token",
        timeoutMs: 5000,
        retryPolicy: { maxAttempts: 1 }
      }
    },
    serviceToken: "provider-token",
    fetch: async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: "provider secret token=must-not-leak" }),
      text: async () => "provider secret token=must-not-leak"
    })
  });
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_http_provider_failure_1",
    input: { query: "network" }
  }));

  assert.equal(result.status, "error");
  assert.equal(result.reason, "product_tool_provider_http_error");
  assert.equal((await repositories.toolCalls.get("tool_call_http_provider_failure_1")).status, "failed");
  assert.equal((await repositories.auditRecords.list()).some((record) => JSON.stringify(record).includes("must-not-leak")), false);
});

test("RuntimeToolExecutor denies tools outside ProductIntegration namespaces before provider execution", async () => {
  let providerCalled = false;
  const productToolProvider = {
    call: async () => {
      providerCalled = true;
      return { output: { matches: [] } };
    }
  };
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({
    productToolProvider,
    productIntegration: {
      ...productIntegrationManifest,
      toolProvider: {
        ...productIntegrationManifest.toolProvider,
        allowedToolNamespaces: ["other."]
      }
    }
  });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_namespace_denied_1",
    input: { query: "blocked" }
  }));

  assert.equal(result.status, "deny");
  assert.equal(result.reason, "tool_outside_product_integration_namespace");
  assert.equal(providerCalled, false);
  assert.equal((await repositories.toolCalls.get("tool_call_namespace_denied_1")).status, "denied");
});

test("RuntimeToolExecutor rejects spoofed runtime scope before provider execution", async () => {
  let providerCalled = false;
  const productToolProvider = {
    call: async () => {
      providerCalled = true;
      return { output: { matches: [] } };
    }
  };
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ productToolProvider });

  const result = await executor.execute({
    ...createRuntimeToolCallInput({
      run,
      runPermissionBoundary,
      toolName: "sample.read",
      toolCallId: "tool_call_spoofed_scope_1",
      input: { query: "spoof" }
    }),
    sessionId: "session_spoofed",
    workspaceId: "workspace_spoofed",
    actorUserId: "user_spoofed",
    runPermissionBoundary: { ...runPermissionBoundary, productId: "spoofed-product" }
  });

  assert.equal(result.status, "deny");
  assert.equal(result.reason, "runtime_tool_call_scope_mismatch");
  assert.equal(providerCalled, false);
  const decision = await repositories.permissionDecisions.get("permission_decision_tool_call_spoofed_scope_1");
  assert.ok(decision.details.mismatches.includes("input.sessionId"));
  assert.ok(decision.details.mismatches.includes("runPermissionBoundary.productId"));
});

test("RuntimeToolExecutor denies protected or schema-invalid tool calls fail closed", async () => {
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture();

  const denied = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "shell.exec",
    toolCallId: "tool_call_denied_1",
    input: { command: "echo no" }
  }));

  assert.equal(denied.status, "deny");
  assert.equal(denied.reason, "protected_tool_family");
  assert.equal((await repositories.toolCalls.get("tool_call_denied_1")).status, "denied");
  assert.equal((await repositories.permissionDecisions.get("permission_decision_tool_call_denied_1")).decision, "deny");

  const invalid = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.read",
    toolCallId: "tool_call_invalid_schema_1",
    input: { limit: 1 }
  }));

  assert.equal(invalid.status, "deny");
  assert.equal(invalid.reason, "tool_input_schema_invalid");
  assert.deepEqual((await repositories.permissionDecisions.get("permission_decision_tool_call_invalid_schema_1")).details.schemaErrors, ["input.query is required"]);
});

test("RuntimeToolExecutor returns ask without provider execution when boundary requires confirmation", async () => {
  const askManifest = {
    ...manifest,
    tools: manifest.tools.map((tool) => tool.name === "sample.propose" ? { ...tool, decision: "ask" } : tool)
  };
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture({ packageManifest: askManifest });

  const result = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.propose",
    toolCallId: "tool_call_ask_1",
    input: { summary: "needs confirmation", idempotencyKey: "idem_ask_1" }
  }));

  assert.equal(result.status, "ask");
  assert.equal(result.terminateTurn, true);
  assert.equal((await repositories.toolCalls.get("tool_call_ask_1")).status, "allowed");
  assert.equal((await repositories.permissionDecisions.get("permission_decision_tool_call_ask_1")).decision, "ask");
  const traceEvents = await repositories.traceEvents.list();
  const artifactEvent = traceEvents.find((event) => event.type === "artifact.created");
  assert.ok(artifactEvent);
  assert.equal(artifactEvent.payload.businessEffectProposal.kind, "business_effect_proposal");
  assert.ok(traceEvents.some((event) => event.type === "run.waiting_for_confirmation" && event.payload.proposalId === artifactEvent.payload.businessEffectProposal.id));
});

test("RuntimeToolExecutor enforces tool-call idempotency for proposal tools", async () => {
  const { repositories, executor, run, runPermissionBoundary } = await createToolExecutorFixture();

  const first = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.propose",
    toolCallId: "tool_call_idem_1",
    input: { summary: "same proposal", idempotencyKey: "idem_tool_1" }
  }));
  const replay = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.propose",
    toolCallId: "tool_call_idem_2",
    input: { summary: "same proposal", idempotencyKey: "idem_tool_1" }
  }));
  const conflict = await executor.execute(createRuntimeToolCallInput({
    run,
    runPermissionBoundary,
    toolName: "sample.propose",
    toolCallId: "tool_call_idem_3",
    input: { summary: "changed proposal", idempotencyKey: "idem_tool_1" }
  }));

  assert.equal(first.status, "ok");
  assert.equal(replay.status, "ok");
  assert.equal(replay.output.proposalId, first.output.proposalId);
  assert.equal(conflict.status, "deny");
  assert.equal(conflict.reason, "tool_idempotency_conflict");
  assert.equal((await repositories.toolCalls.get("tool_call_idem_2")).status, "executed");
  assert.equal((await repositories.permissionDecisions.get("permission_decision_tool_call_idem_2")).reason, "tool_idempotency_replay");
  assert.equal((await repositories.idempotencyKeys.get("tool_call:run_tool_executor_1:idem_tool_1")).resultRef, "tool_call_idem_1");
});
