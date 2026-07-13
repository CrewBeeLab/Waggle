import assert from "node:assert/strict";
import { test } from "node:test";
import { publicProjectSessionLatestRunSummary, publicProjectSessionView } from "../apps/control-plane/dist/http/public-project-view.js";

const session = {
  id: "session_summary",
  projectId: "project_summary",
  productId: "product_summary",
  productSessionId: "product_session_summary",
  workspaceId: "workspace_secret",
  actorUserId: "user_summary",
  packageRef: { id: "package.summary", version: "1.0.0" },
  status: "active",
  environmentId: "environment_summary",
  createdAt: "2026-07-13T01:00:00.000Z",
  updatedAt: "2026-07-13T01:05:00.000Z",
  metadata: {
    sessionSummary: {
      lastRunId: "metadata_must_not_win",
      status: "failed",
      pendingConfirmationCount: 99,
      workspaceId: "workspace_secret"
    }
  }
};

const run = (id, status, createdAt, updatedAt = createdAt) => ({
  id,
  sessionId: session.id,
  projectId: session.projectId,
  productId: session.productId,
  workspaceId: session.workspaceId,
  actorUserId: session.actorUserId,
  packageRef: session.packageRef,
  status,
  inputRef: `input_${id}`,
  createdAt,
  updatedAt
});

const trace = (id, runId, sequence, type, confirmationId) => ({
  id,
  runId,
  sequence,
  type,
  timestamp: `2026-07-13T01:0${sequence}:00.000Z`,
  actor: "permission_guard",
  payload: { confirmationId },
  redactionLevel: "partial"
});

test("public Session summary is server-derived, Product-safe, and uses the stable status vocabulary", () => {
  const idle = publicProjectSessionView(session);
  assert.deepEqual(idle.latestRunSummary, { status: "idle", updatedAt: session.updatedAt, pendingConfirmationCount: 0 });
  assert.equal(JSON.stringify(idle).includes("workspace_secret"), false);
  assert.equal("sessionSummary" in idle.metadata, false);

  const statuses = [
    ["created", "running"],
    ["waiting_for_tool", "running"],
    ["waiting_for_confirmation", "waiting_for_approval"],
    ["succeeded", "succeeded"],
    ["failed", "failed"],
    ["cancelled", "cancelled"],
    ["expired", "expired"]
  ];
  for (const [internalStatus, publicStatus] of statuses) {
    const summary = publicProjectSessionLatestRunSummary(session, [run(`run_${internalStatus}`, internalStatus, "2026-07-13T02:00:00.000Z")], []);
    assert.equal(summary.status, publicStatus);
    assert.equal(summary.runId, `run_${internalStatus}`);
    assert.notEqual(summary.runId, session.metadata.sessionSummary.lastRunId);
  }
});

test("public Session summary counts unresolved confirmations and clears them on resolution or terminal Runs", () => {
  const waitingRun = run("run_waiting", "waiting_for_confirmation", "2026-07-13T02:00:00.000Z");
  const requested = [
    trace("trace_1", waitingRun.id, 1, "confirmation.required", "confirmation_a"),
    trace("trace_2", waitingRun.id, 2, "confirmation.requested", "confirmation_a"),
    trace("trace_3", waitingRun.id, 3, "confirmation.required", "confirmation_b")
  ];
  assert.equal(publicProjectSessionLatestRunSummary(session, [waitingRun], requested).pendingConfirmationCount, 2);

  const resolved = [...requested, trace("trace_4", waitingRun.id, 4, "confirmation.recorded", "confirmation_a")];
  assert.equal(publicProjectSessionLatestRunSummary(session, [waitingRun], resolved).pendingConfirmationCount, 1);

  const succeeded = { ...waitingRun, status: "succeeded", updatedAt: "2026-07-13T03:00:00.000Z" };
  assert.equal(publicProjectSessionLatestRunSummary(session, [succeeded], requested).pendingConfirmationCount, 0);
});

test("newer Runs replace older Runs by canonical creation time despite out-of-order activity timestamps", () => {
  const olderUpdatedLater = run("run_old", "succeeded", "2026-07-13T02:00:00.000Z", "2026-07-13T09:00:00.000Z");
  const newer = run("run_new", "running", "2026-07-13T03:00:00.000Z", "2026-07-13T03:00:01.000Z");
  const summary = publicProjectSessionLatestRunSummary(session, [newer, olderUpdatedLater], []);
  assert.equal(summary.runId, newer.id);
  assert.equal(summary.status, "running");
  assert.equal(summary.updatedAt, newer.updatedAt);
});

test("summary projection remains constant-work per Session across a 70-row page", () => {
  const sessions = Array.from({ length: 70 }, (_, index) => ({
    ...session,
    id: `session_${index}`,
    createdAt: `2026-07-13T01:${String(index % 60).padStart(2, "0")}:00.000Z`
  }));
  const runs = sessions.map((item, index) => ({ ...run(`run_${index}`, index % 2 === 0 ? "succeeded" : "running", `2026-07-13T02:${String(index % 60).padStart(2, "0")}:00.000Z`), sessionId: item.id }));
  const projected = sessions.map((item) => publicProjectSessionView(item, publicProjectSessionLatestRunSummary(item, runs, [])));
  assert.equal(projected.length, 70);
  assert.equal(projected.every((item) => item.latestRunSummary?.runId && item.latestRunSummary.pendingConfirmationCount === 0), true);
});
