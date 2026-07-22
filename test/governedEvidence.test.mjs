import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";
import { defaultProjectPolicy } from "../packages/protocol/dist/index.js";

test("governed evidence is typed, bounded, privacy-safe, and lifecycle authorized", async () => {
  const directory = mkdtempSync(join(tmpdir(), "waggle-governed-evidence-"));
  const config = loadControlPlaneConfigFromEnv({ WAGGLE_PROFILE: "desktop-local", WAGGLE_STORAGE_DRIVER: "sqlite", WAGGLE_SQLITE_FILE: join(directory, "evidence.db") });
  const { app, services } = await createControlPlaneApp({ config });
  try {
    await seedEvidence(services);
    const bootstrap = (await app.inject({ method: "GET", url: "/waggle/v1/client/bootstrap" })).json();
    assert.deepEqual(bootstrap.capabilities.governedRunEvidence, { version: "v1", maximumPageSize: 50 });
    const openapi = (await app.inject({ method: "GET", url: "/waggle/v1/openapi.json" })).json();
    assert.ok(openapi.paths["/waggle/v1/runs/{runId}/governed-evidence"].get);
    assert.ok(openapi.components.schemas.GovernedRunEvidenceResponse);

    const first = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_governed_1/governed-evidence?actorRef=user%3Agoverned&limit=3" });
    assert.equal(first.statusCode, 200);
    const firstBody = first.json();
    assert.equal(firstBody.schemaVersion, "waggle.governed_evidence.v1");
    assert.equal(firstBody.status, "succeeded");
    assert.equal(firstBody.summary.validation, "passed");
    assert.equal(firstBody.summary.artifactCount, 1);
    assert.equal(firstBody.summary.changeCount, 1);
    assert.equal(firstBody.details.length, 3);
    assert.equal(firstBody.truncated, true);
    assert.ok(firstBody.nextCursor);

    const second = await app.inject({ method: "GET", url: `/waggle/v1/runs/run_governed_1/governed-evidence?actorRef=user%3Agoverned&limit=50&cursor=${encodeURIComponent(firstBody.nextCursor)}` });
    assert.equal(second.statusCode, 200);
    const allDetails = [...firstBody.details, ...second.json().details];
    assert.equal(allDetails.length, firstBody.detailCount);
    assert.ok(allDetails.some((detail) => detail.kind === "artifact" && detail.resource === "project_artifact_center"));
    assert.ok(allDetails.some((detail) => detail.kind === "change" && detail.resource === "run_changes"));
    assert.equal(new Set(allDetails.map((detail) => JSON.stringify(detail))).size, allDetails.length);
    assertPrivacySafe(firstBody);
    assertPrivacySafe(second.json());

    const wrongActor = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_governed_1/governed-evidence?actorRef=user%3Aother" });
    assert.equal(wrongActor.statusCode, 403);
    const wrongCursor = await app.inject({ method: "GET", url: `/waggle/v1/runs/run_governed_1/governed-evidence?actorRef=user%3Aother&cursor=${encodeURIComponent(firstBody.nextCursor)}` });
    assert.equal(wrongCursor.statusCode, 403);

    const project = await services.storage.repositories.projects.get("project_governed_1");
    await services.storage.repositories.projects.upsert({ ...project, status: "archived", updatedAt: "2026-07-22T02:00:00.000Z" });
    const gone = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_governed_1/governed-evidence?actorRef=user%3Agoverned" });
    assert.equal(gone.statusCode, 410);
    assert.equal(gone.json().error, "governed_evidence_gone");
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

async function seedEvidence(services) {
  const createdAt = "2026-07-22T00:00:00.000Z";
  await services.storage.repositories.projects.upsert({ id: "project_governed_1", displayName: "Governed", status: "active", policy: defaultProjectPolicy, createdAt, updatedAt: createdAt });
  await services.storage.repositories.agentSessions.upsert({ id: "session_governed_1", projectId: "project_governed_1", productId: "desktop", productSessionId: "session_governed_1", workspaceId: "workspace_secret", actorUserId: "user:governed", packageRef: { id: "sample.assistant", version: "0.7.0" }, status: "active", environmentId: "environment_secret", createdAt, updatedAt: createdAt });
  await services.storage.repositories.agentRuns.upsert({ id: "run_governed_1", sessionId: "session_governed_1", projectId: "project_governed_1", productId: "desktop", workspaceId: "workspace_secret", actorUserId: "user:governed", packageRef: { id: "sample.assistant", version: "0.7.0" }, status: "succeeded", inputRef: "prompt_secret", createdAt, updatedAt: "2026-07-22T01:00:00.000Z", completedAt: "2026-07-22T01:00:00.000Z" });
  const events = [
    ["trace_prepare", "run.package_loaded", 1, "2026-07-22T00:01:00.000Z", { prompt: "must not leak" }],
    ["trace_start", "run.started", 2, "2026-07-22T00:02:00.000Z", { workerId: "internal" }],
    ["trace_tool", "tool.call.completed", 3, "2026-07-22T00:03:00.000Z", { toolCallId: "tool_governed_1", command: "secret" }],
    ["trace_confirmation", "confirmation.required", 4, "2026-07-22T00:04:00.000Z", { confirmationId: "confirmation_secret", reason: "private" }],
    ["trace_decision", "confirmation.recorded", 5, "2026-07-22T00:05:00.000Z", { confirmationId: "confirmation_secret", decision: "approve" }],
    ["trace_message", "message.completed", 6, "2026-07-22T00:06:00.000Z", { content: "private output" }],
    ["trace_terminal", "run.succeeded", 7, "2026-07-22T01:00:00.000Z", { finalText: "private output" }]
  ];
  for (const [id, type, sequence, timestamp, payload] of events) await services.storage.repositories.traceEvents.create({ id, runId: "run_governed_1", type, sequence, timestamp, actor: "system", payload, redactionLevel: "partial" });
  await services.storage.repositories.permissionDecisions.upsert({ id: "permission_secret", runId: "run_governed_1", toolCallId: "tool_governed_1", decision: "allow", reason: "private policy", details: { path: "secret.txt" }, createdAt: "2026-07-22T00:03:00.000Z" });
  await services.storage.repositories.workspaceFileOperations.upsert({ id: "operation_secret", projectId: "project_governed_1", workspaceId: "workspace_secret", runId: "run_governed_1", toolCallId: "tool_governed_1", operation: "artifact", path: "private/summary.md", decision: "allow", reason: "private", artifactKind: "document", afterHash: "sha256:safe", createdAt: "2026-07-22T00:07:00.000Z" });
  await services.storage.repositories.workspaceDiffSnapshots.upsert({ id: "diff_governed_1", projectId: "project_governed_1", workspaceId: "workspace_secret", runId: "run_governed_1", toolCallId: "tool_governed_1", files: [{ path: "private/source.ts", additions: 1, deletions: 0, beforeHash: "a", afterHash: "b", patch: "secret" }], additions: 1, deletions: 0, createdAt: "2026-07-22T00:08:00.000Z" });
}

function assertPrivacySafe(value) {
  const serialized = JSON.stringify(value);
  for (const forbidden of ["must not leak", "private output", "secret.txt", "private/", "workspace_secret", "environment_secret", "tool_governed_1", "confirmation_secret", "permission_secret", "operation_secret", "trace_"]) {
    assert.equal(serialized.includes(forbidden), false, forbidden);
  }
}
