import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";
import { defaultProjectPolicy } from "../packages/protocol/dist/index.js";

test("active task snapshot publishes a stable privacy-bounded cross-project contract", async () => {
  const harness = await createHarness();
  try {
    await seedRun(harness.services, { projectId: "project_a", sessionId: "session_a", runId: "run_queued", actorRef: "user:a", status: "worker_scheduled", createdAt: "2026-07-21T01:00:00.000Z", sequence: 3 });
    await seedRun(harness.services, { projectId: "project_b", sessionId: "session_b", runId: "run_waiting", actorRef: "user:a", status: "waiting_for_confirmation", createdAt: "2026-07-21T02:00:00.000Z", sequence: 8 });
    await seedRun(harness.services, { projectId: "project_c", sessionId: "session_c", runId: "run_running", actorRef: "user:a", status: "running", createdAt: "2026-07-21T03:00:00.000Z", sequence: 13 });
    await seedRun(harness.services, { projectId: "project_other", sessionId: "session_other", runId: "run_other", actorRef: "user:b", status: "context_packed", createdAt: "2026-07-21T04:00:00.000Z", sequence: 2 });

    const bootstrap = (await harness.app.inject({ method: "GET", url: "/waggle/v1/client/bootstrap" })).json();
    assert.equal(bootstrap.capabilities.activeTaskSnapshot, true);
    const protocol = (await harness.app.inject({ method: "GET", url: "/waggle/v1/protocol" })).json();
    assert.ok(protocol.schemas.some((schema) => schema.typeName === "ActiveTaskSnapshotResponse"));
    const openApi = (await harness.app.inject({ method: "GET", url: "/waggle/v1/openapi.json" })).json();
    assert.ok(openApi.paths["/waggle/v1/active-tasks"].get);
    assert.ok(openApi.components.schemas.ActiveTaskItem);
    assert.ok(openApi.components.schemas.ActiveTaskSnapshotResponse);

    const originalTraceList = harness.services.storage.repositories.traceEvents.list.bind(harness.services.storage.repositories.traceEvents);
    let fullTraceScans = 0;
    harness.services.storage.repositories.traceEvents.list = async () => {
      fullTraceScans += 1;
      return originalTraceList();
    };

    const beforeCounts = await repositoryCounts(harness.services);
    fullTraceScans = 0;
    const first = await getSnapshot(harness.app, "?limit=1&actorRef=user%3Aa");
    assert.equal(first.statusCode, 200);
    assert.equal(first.body.items.length, 1);
    assert.deepEqual(first.body.items[0], {
      projectId: "project_a",
      sessionId: "session_a",
      runId: "run_queued",
      status: "queued",
      updatedAt: "2026-07-21T01:00:00.000Z",
      requiresAction: false,
      eventSequence: 3
    });
    assert.equal(first.body.hasMore, true);
    assert.ok(first.body.nextCursor);
    assert.equal(fullTraceScans, 0);
    assertPrivacyBounded(first.body.items[0]);
    assert.deepEqual(await repositoryCounts(harness.services), beforeCounts);

    const waiting = await harness.services.storage.repositories.agentRuns.get("run_waiting");
    await harness.services.storage.repositories.agentRuns.upsert({ ...waiting, status: "waiting_for_tool", updatedAt: "2026-07-22T05:00:00.000Z" });
    await seedRun(harness.services, { projectId: "project_later", sessionId: "session_later", runId: "run_after_snapshot", actorRef: "user:a", status: "running", createdAt: new Date(Date.parse(first.body.snapshotAt) + 1_000).toISOString(), sequence: 1 });

    const second = await getSnapshot(harness.app, `?limit=1&actorRef=user%3Aa&cursor=${encodeURIComponent(first.body.nextCursor)}`);
    assert.equal(second.body.snapshotAt, first.body.snapshotAt);
    assert.equal(second.body.items[0].runId, "run_waiting");
    assert.equal(second.body.items[0].status, "running");
    assert.equal(second.body.items[0].requiresAction, false);
    const third = await getSnapshot(harness.app, `?limit=1&actorRef=user%3Aa&cursor=${encodeURIComponent(second.body.nextCursor)}`);
    assert.deepEqual(third.body.items.map((item) => item.runId), ["run_running"]);
    assert.equal(third.body.hasMore, false);
    assert.equal(third.body.items.some((item) => item.runId === "run_after_snapshot"), false);

    const running = await harness.services.storage.repositories.agentRuns.get("run_running");
    await harness.services.storage.repositories.agentRuns.upsert({ ...running, status: "succeeded", updatedAt: "2026-07-22T06:00:00.000Z", completedAt: "2026-07-22T06:00:00.000Z" });
    const projectB = await harness.services.storage.repositories.projects.get("project_b");
    await harness.services.storage.repositories.projects.upsert({ ...projectB, status: "archived", updatedAt: "2026-07-22T06:00:00.000Z" });
    const current = await getSnapshot(harness.app, "?actorRef=user%3Aa");
    assert.deepEqual(current.body.items.map((item) => item.runId), ["run_queued"]);
    const otherActor = await getSnapshot(harness.app, "?actorRef=user%3Ab");
    assert.deepEqual(otherActor.body.items.map((item) => [item.runId, item.status]), [["run_other", "starting"]]);

    const malformed = await getSnapshot(harness.app, "?cursor=not%20a%20cursor");
    assert.equal(malformed.statusCode, 400);
    assert.equal(malformed.body.error, "active_task_cursor_invalid");
    const invalidLimit = await getSnapshot(harness.app, "?limit=101");
    assert.equal(invalidLimit.statusCode, 400);
    assert.equal(invalidLimit.body.error, "invalid_active_task_request");
  } finally {
    await harness.close();
  }
});

test("active task snapshot paginates 24+ runs without omissions or duplicates", async () => {
  const harness = await createHarness();
  try {
    for (let index = 0; index < 27; index += 1) {
      await seedRun(harness.services, {
        projectId: "project_many",
        sessionId: "session_many",
        runId: `run_${String(index).padStart(2, "0")}`,
        actorRef: "user:many",
        status: index % 4 === 0 ? "worker_scheduled" : index % 4 === 1 ? "package_loaded" : index % 4 === 2 ? "running" : "waiting_for_confirmation",
        createdAt: new Date(Date.UTC(2026, 6, 21, 1, index)).toISOString(),
        sequence: index + 1
      });
    }
    const found = [];
    let cursor;
    let snapshotAt;
    do {
      const query = new URLSearchParams({ limit: "10", actorRef: "user:many", ...(cursor === undefined ? {} : { cursor }) });
      const page = await getSnapshot(harness.app, `?${query}`);
      assert.equal(page.statusCode, 200);
      snapshotAt ??= page.body.snapshotAt;
      assert.equal(page.body.snapshotAt, snapshotAt);
      found.push(...page.body.items.map((item) => item.runId));
      cursor = page.body.nextCursor;
      if (!page.body.hasMore) break;
      assert.ok(cursor);
    } while (true);
    assert.equal(found.length, 27);
    assert.equal(new Set(found).size, 27);
    assert.deepEqual(found, Array.from({ length: 27 }, (_, index) => `run_${String(index).padStart(2, "0")}`));
  } finally {
    await harness.close();
  }
});

async function createHarness() {
  const directory = mkdtempSync(join(tmpdir(), "waggle-active-tasks-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(directory, "active-tasks.db")
  });
  const { app, services } = await createControlPlaneApp({ config });
  return {
    app,
    services,
    async close() {
      await app.close();
      rmSync(directory, { recursive: true, force: true });
    }
  };
}

async function seedRun(services, input) {
  await services.storage.repositories.projects.upsert({ id: input.projectId, displayName: input.projectId, status: "active", policy: defaultProjectPolicy, createdAt: input.createdAt, updatedAt: input.createdAt });
  await services.storage.repositories.agentSessions.upsert({ id: input.sessionId, projectId: input.projectId, productId: "desktop", productSessionId: input.sessionId, workspaceId: `workspace_${input.projectId}`, actorUserId: input.actorRef, packageRef: { id: "waggle.general-task-agent", version: "0.1.0" }, status: "active", environmentId: `environment_${input.projectId}`, createdAt: input.createdAt, updatedAt: input.createdAt });
  await services.storage.repositories.agentRuns.upsert({ id: input.runId, sessionId: input.sessionId, projectId: input.projectId, productId: "desktop", workspaceId: `workspace_${input.projectId}`, actorUserId: input.actorRef, packageRef: { id: "waggle.general-task-agent", version: "0.1.0" }, status: input.status, inputRef: `private_prompt_${input.runId}`, createdAt: input.createdAt, updatedAt: input.createdAt, metadata: { sessionTitle: "must not leak", credential: "must not leak" } });
  await services.storage.repositories.traceEvents.create({ id: `trace_${input.runId}`, runId: input.runId, type: "message.completed", sequence: input.sequence, timestamp: input.createdAt, actor: "agent", payload: { modelText: "must not leak", toolInput: "must not leak" }, redactionLevel: "partial" });
}

async function repositoryCounts(services) {
  const [projects, sessions, runs, events] = await Promise.all([
    services.storage.repositories.projects.list(),
    services.storage.repositories.agentSessions.list(),
    services.storage.repositories.agentRuns.list(),
    services.storage.repositories.traceEvents.list()
  ]);
  return { projects: projects.length, sessions: sessions.length, runs: runs.length, events: events.length };
}

async function getSnapshot(app, query) {
  const response = await app.inject({ method: "GET", url: `/waggle/v1/active-tasks${query}` });
  return { statusCode: response.statusCode, body: response.json() };
}

function assertPrivacyBounded(item) {
  assert.deepEqual(Object.keys(item).sort(), ["eventSequence", "projectId", "requiresAction", "runId", "sessionId", "status", "updatedAt"]);
  const serialized = JSON.stringify(item);
  for (const forbidden of ["prompt", "title", "message", "modelText", "tool", "file", "evidence", "credential", "boundary", "payload"]) {
    assert.equal(serialized.toLowerCase().includes(forbidden.toLowerCase()), false);
  }
}
