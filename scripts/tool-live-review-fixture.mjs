export const reviewCleanupOrder = Object.freeze([
  "capture_relationship",
  "archive_project_sessions",
  "archive_project",
  "verify_no_active_run_session_workspace"
]);

export function buildReviewRelationship(input) {
  const projectId = asNonEmptyString(input.raw?.projectId);
  const sessionId = asNonEmptyString(input.raw?.sessionId);
  const runId = asNonEmptyString(input.raw?.runId);
  if (projectId === undefined || sessionId === undefined || runId === undefined) return undefined;

  return {
    caseName: String(input.caseName),
    projectId,
    sessionId,
    runId,
    agentPackage: {
      id: String(input.packageManifest.packageId),
      version: String(input.packageManifest.version)
    },
    retention: input.keepProjects ? "retained_for_desktop_review" : "captured_before_cleanup",
    cleanup: normalizeCleanup(input.cleanup)
  };
}

export function buildReviewFixture(input) {
  return {
    kind: "WCP-TOOL-LIVE-001-desktop-review-fixture",
    batchId: String(input.batchId),
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    retention: input.keepProjects ? "retained_for_desktop_review" : "captured_before_cleanup",
    sensitivity: {
      localOnly: true,
      containsOpaqueResourceIds: true,
      containsRawCredential: false,
      containsTaskContent: false,
      containsPrivateTrace: false
    },
    cleanup: {
      requiredAfterReview: input.keepProjects,
      order: [...reviewCleanupOrder]
    },
    relationships: input.relationships.filter((item) => item !== undefined)
  };
}

function normalizeCleanup(value) {
  if (value?.skipped === true) {
    return { skipped: true, reason: value.reason ?? "retained_for_desktop_review" };
  }
  return {
    skipped: false,
    sessionsArchived: value?.sessionsArchived ?? 0,
    projectArchived: value?.projectArchived === true,
    activeRuns: value?.activeRuns ?? 0,
    activeSessions: value?.activeSessions ?? 0,
    activeWorkspaces: value?.activeWorkspaces ?? 0,
    errorCount: Array.isArray(value?.errors) ? value.errors.length : 0
  };
}

function asNonEmptyString(value) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
