import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";
import { encodeAttentionCursor } from "../apps/control-plane/dist/http/attention-http-routes.js";
import { defaultProjectPolicy } from "../packages/protocol/dist/index.js";

test("task attention feed resumes across closed clients, projects, pagination, and replay", async () => {
  const harness = await createHarness();
  try {
    await seedProjectRun(harness.services, { projectId: "project_a", sessionId: "session_a", runId: "run_a", actorRef: "user:a", status: "succeeded", timestamp: "2026-07-22T01:00:00.000Z" });
    await seedProjectRun(harness.services, { projectId: "project_b", sessionId: "session_b", runId: "run_b", actorRef: "user:b", status: "failed", timestamp: "2026-07-22T02:00:00.000Z" });
    harness.services.storage.repositories.traceEvents.list = async () => { throw new Error("attention_must_not_full_scan_trace_history"); };

    const protocol = await harness.app.inject({ method: "GET", url: "/waggle/v1/protocol" });
    assert.ok(protocol.json().schemas.some((schema) => schema.typeName === "TaskAttentionFeedResponse"));
    const openApi = (await harness.app.inject({ method: "GET", url: "/waggle/v1/openapi.json" })).json();
    assert.ok(openApi.paths["/waggle/v1/attention"].get);
    assert.ok(openApi.components.schemas.TaskAttentionItem);
    assert.ok(openApi.components.schemas.TaskAttentionFeedResponse);

    const firstPage = await getFeed(harness.app, "?limit=1");
    assert.equal(firstPage.statusCode, 200);
    assert.equal(firstPage.body.items.length, 1);
    assert.equal(firstPage.body.items[0].kind, "completed");
    assert.equal(firstPage.body.hasMore, true);
    assert.ok(firstPage.body.nextCursor);

    const replay = await getFeed(harness.app, "?limit=1");
    assert.deepEqual(replay.body, firstPage.body);

    const secondPage = await getFeed(harness.app, `?limit=1&afterCursor=${encodeURIComponent(firstPage.body.nextCursor)}`);
    assert.equal(secondPage.body.items[0].projectId, "project_b");
    assert.equal(secondPage.body.items[0].kind, "failed");
    assert.equal(secondPage.body.hasMore, false);
    const closedClientCursor = secondPage.body.nextCursor;

    await harness.services.storage.repositories.traceEvents.create(traceEvent("trace_run_a_terminal_replay", "run_a", "run.succeeded", 99, "2026-07-22T03:00:00.000Z", { prompt: "must not leak" }));
    await seedProjectRun(harness.services, { projectId: "project_c", sessionId: "session_c", runId: "run_c", actorRef: "user:c", status: "cancelled", timestamp: "2026-07-22T04:00:00.000Z" });

    const resumed = await getFeed(harness.app, `?afterCursor=${encodeURIComponent(closedClientCursor)}`);
    assert.deepEqual(resumed.body.items.map((item) => item.runId), ["run_c"]);
    assert.equal(resumed.body.items[0].kind, "cancelled");
    assertPrivacyBounded(resumed.body.items[0]);

    const allProjects = await getFeed(harness.app, "");
    assert.deepEqual(allProjects.body.items.map((item) => item.projectId), ["project_a", "project_b", "project_c"]);
    const actorScoped = await getFeed(harness.app, "?actorRef=user%3Ab");
    assert.deepEqual(actorScoped.body.items.map((item) => item.projectId), ["project_b"]);
  } finally {
    await harness.close();
  }
});

test("task attention feed fails closed after project archival and reports cursor retention boundaries", async () => {
  const harness = await createHarness();
  try {
    await seedProjectRun(harness.services, { projectId: "project_visible", sessionId: "session_visible", runId: "run_visible", actorRef: "user:visible", status: "waiting_for_confirmation", timestamp: "2026-07-22T05:00:00.000Z", confirmationId: "confirmation_secret" });
    const visible = await getFeed(harness.app, "");
    assert.equal(visible.body.items.length, 1);
    assert.equal(visible.body.items[0].kind, "approval_required");
    assert.equal(visible.body.items[0].requiresAction, true);
    assert.equal(visible.body.items[0].status, "pending");
    assertPrivacyBounded(visible.body.items[0]);

    await harness.services.storage.repositories.traceEvents.create(traceEvent("trace_confirmation_resolved", "run_visible", "confirmation.recorded", 2, "2026-07-22T05:01:00.000Z", { confirmationId: "confirmation_secret", decision: "approved" }));
    const resolved = await getFeed(harness.app, "");
    assert.equal(resolved.body.items[0].requiresAction, false);
    assert.equal(resolved.body.items[0].status, "resolved");

    const project = await harness.services.storage.repositories.projects.get("project_visible");
    await harness.services.storage.repositories.projects.upsert({ ...project, status: "archived", updatedAt: "2026-07-22T06:00:00.000Z" });
    const revoked = await getFeed(harness.app, "");
    assert.deepEqual(revoked.body.items, []);
    assert.equal(revoked.body.nextCursor, visible.body.nextCursor);

    const staleCursor = encodeAttentionCursor({ occurredAt: "2026-07-21T00:00:00.000Z", eventId: "trace_retired" });
    const expired = await getFeed(harness.app, `?afterCursor=${encodeURIComponent(staleCursor)}`);
    assert.equal(expired.statusCode, 410);
    assert.equal(expired.body.error, "attention_cursor_expired");
    assert.equal(expired.body.earliestCursor, visible.body.retention.earliestCursor);

    const malformed = await getFeed(harness.app, "?afterCursor=not%20a%20cursor");
    assert.equal(malformed.statusCode, 400);
    assert.equal(malformed.body.error, "attention_cursor_invalid");
  } finally {
    await harness.close();
  }
});

async function createHarness() {
  const directory = mkdtempSync(join(tmpdir(), "waggle-attention-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(directory, "attention.db")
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

async function seedProjectRun(services, input) {
  const createdAt = "2026-07-22T00:00:00.000Z";
  await services.storage.repositories.projects.upsert({ id: input.projectId, displayName: input.projectId, status: "active", policy: defaultProjectPolicy, createdAt, updatedAt: createdAt });
  await services.storage.repositories.agentSessions.upsert({ id: input.sessionId, projectId: input.projectId, productId: "desktop", productSessionId: input.sessionId, workspaceId: `workspace_${input.projectId}`, actorUserId: input.actorRef, packageRef: { id: "waggle.general-task-agent", version: "0.1.0" }, status: "active", environmentId: `environment_${input.projectId}`, createdAt, updatedAt: createdAt });
  await services.storage.repositories.agentRuns.upsert({ id: input.runId, sessionId: input.sessionId, projectId: input.projectId, productId: "desktop", workspaceId: `workspace_${input.projectId}`, actorUserId: input.actorRef, packageRef: { id: "waggle.general-task-agent", version: "0.1.0" }, status: input.status, inputRef: `input_${input.runId}`, createdAt, updatedAt: input.timestamp, ...(input.status === "succeeded" || input.status === "failed" || input.status === "cancelled" || input.status === "expired" ? { completedAt: input.timestamp } : {}) });
  const eventType = input.confirmationId === undefined ? `run.${input.status}` : "confirmation.required";
  await services.storage.repositories.traceEvents.create(traceEvent(`trace_${input.runId}_attention`, input.runId, eventType, 1, input.timestamp, input.confirmationId === undefined ? { modelText: "must not leak" } : { confirmationId: input.confirmationId, reason: "must not leak" }));
}

function traceEvent(id, runId, type, sequence, timestamp, payload) {
  return { id, runId, type, sequence, timestamp, actor: "system", payload, redactionLevel: "partial" };
}

async function getFeed(app, query) {
  const response = await app.inject({ method: "GET", url: `/waggle/v1/attention${query}` });
  return { statusCode: response.statusCode, body: response.json() };
}

function assertPrivacyBounded(item) {
  assert.deepEqual(Object.keys(item).sort(), ["cursor", "id", "kind", "occurredAt", "projectId", "requiresAction", "runId", "sessionId", "status", "title"]);
  const serialized = JSON.stringify(item);
  for (const forbidden of ["prompt", "modelText", "reason", "confirmation_secret", "credential", "payload"]) {
    assert.equal(serialized.includes(forbidden), false);
  }
}
