import assert from "node:assert/strict";
import test from "node:test";
import { buildReviewFixture, buildReviewRelationship, reviewCleanupOrder } from "../scripts/tool-live-review-fixture.mjs";

const manifest = { packageId: "waggle.tool-live-coding-agent", version: "0.1.5" };
const raw = { projectId: "project_live", sessionId: "session_live", runId: "run_live" };

test("tool live review fixture preserves a bounded queryable relationship for delayed Desktop review", () => {
  const relationship = buildReviewRelationship({
    caseName: "long-chain",
    raw,
    packageManifest: manifest,
    keepProjects: true,
    cleanup: { skipped: true, reason: "retained_for_desktop_review" }
  });
  const fixture = buildReviewFixture({ batchId: "batch-1", keepProjects: true, relationships: [relationship], generatedAt: "2026-07-22T00:00:00.000Z" });

  assert.deepEqual(fixture.relationships[0], {
    caseName: "long-chain",
    projectId: "project_live",
    sessionId: "session_live",
    runId: "run_live",
    agentPackage: { id: manifest.packageId, version: manifest.version },
    retention: "retained_for_desktop_review",
    cleanup: { skipped: true, reason: "retained_for_desktop_review" }
  });
  assert.equal(fixture.cleanup.requiredAfterReview, true);
  assert.deepEqual(fixture.cleanup.order, reviewCleanupOrder);
  assert.deepEqual(fixture.sensitivity, {
    localOnly: true,
    containsOpaqueResourceIds: true,
    containsRawCredential: false,
    containsTaskContent: false,
    containsPrivateTrace: false
  });
});

test("tool live review fixture records capture-before-cleanup without claiming retained resources", () => {
  const relationship = buildReviewRelationship({
    caseName: "repeat-01",
    raw,
    packageManifest: manifest,
    keepProjects: false,
    cleanup: { sessionsArchived: 1, projectArchived: true, activeRuns: 0, activeSessions: 0, activeWorkspaces: 0, errors: [] }
  });
  const fixture = buildReviewFixture({ batchId: "batch-2", keepProjects: false, relationships: [relationship] });

  assert.equal(fixture.retention, "captured_before_cleanup");
  assert.equal(fixture.cleanup.requiredAfterReview, false);
  assert.deepEqual(fixture.relationships[0].cleanup, {
    skipped: false,
    sessionsArchived: 1,
    projectArchived: true,
    activeRuns: 0,
    activeSessions: 0,
    activeWorkspaces: 0,
    errorCount: 0
  });
});

test("incomplete acceptance cases do not publish non-queryable review coordinates", () => {
  const relationship = buildReviewRelationship({
    caseName: "repeat-01",
    raw: { projectId: "project_live", runId: "run_live" },
    packageManifest: manifest,
    keepProjects: true,
    cleanup: { skipped: true }
  });
  assert.equal(relationship, undefined);
});
