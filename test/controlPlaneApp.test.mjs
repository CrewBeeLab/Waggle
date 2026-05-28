import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createControlPlaneApp, loadControlPlaneConfigFromEnv } from "../apps/control-plane/dist/index.js";

test("Control Plane starts as Fastify app with SQLite local storage", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app } = await createControlPlaneApp({ config });
  try {
    const healthResponse = await app.inject({ method: "GET", url: "/waggle/v1/health" });
    assert.equal(healthResponse.statusCode, 200);
    const health = healthResponse.json();
    assert.equal(health.status, "ok");
    assert.equal(health.storage.status, "healthy");

    const storageResponse = await app.inject({ method: "GET", url: "/waggle/v1/system/storage" });
    assert.equal(storageResponse.statusCode, 200);
    const storage = storageResponse.json();
    assert.equal(storage.profile, "desktop-local");
    assert.equal(storage.driver, "sqlite");
    assert.equal(storage.capabilities.supportsSingleWriterQueue, true);
    assert.equal(storage.hidesSecrets, true);
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Control Plane creates and reads AgentSession and AgentRun records", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-control-plane-"));
  const config = loadControlPlaneConfigFromEnv({
    WAGGLE_PROFILE: "desktop-local",
    WAGGLE_STORAGE_DRIVER: "sqlite",
    WAGGLE_SQLITE_FILE: join(tempDir, "control-plane.local.db")
  });

  const { app } = await createControlPlaneApp({ config });
  try {
    const createSessionResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions",
      payload: {
        id: "session_test_http_1",
        productId: "sample.product",
        productSessionId: "product_session_http_1",
        workspaceId: "workspace_http_1",
        actorUserId: "user_http_1",
        packageRef: { id: "sample.assistant", version: "0.7.0" }
      }
    });
    assert.equal(createSessionResponse.statusCode, 201);
    assert.equal(createSessionResponse.json().id, "session_test_http_1");

    const readSessionResponse = await app.inject({ method: "GET", url: "/waggle/v1/sessions/session_test_http_1" });
    assert.equal(readSessionResponse.statusCode, 200);
    assert.equal(readSessionResponse.json().productSessionId, "product_session_http_1");

    const createRunResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_1",
        inputRef: "input_ref_http_1"
      }
    });
    assert.equal(createRunResponse.statusCode, 201);
    assert.equal(createRunResponse.json().sessionId, "session_test_http_1");
    assert.equal(createRunResponse.json().status, "permission_boundary_compiled");
    assert.ok(createRunResponse.json().runPermissionBoundaryId.startsWith("rpb_"));

    const readRunResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1" });
    assert.equal(readRunResponse.statusCode, 200);
    assert.equal(readRunResponse.json().inputRef, "input_ref_http_1");

    const boundaryResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/run-permission-boundary" });
    assert.equal(boundaryResponse.statusCode, 200);
    assert.equal(boundaryResponse.json().kind, "RunPermissionBoundary");
    assert.equal(boundaryResponse.json().boundaryId, createRunResponse.json().runPermissionBoundaryId);
    assert.equal(boundaryResponse.json().runId, "run_test_http_1");
    assert.deepEqual(boundaryResponse.json().allowedTools, ["sample.read", "sample.propose", "waggle.memory.recall", "waggle.event.emit"]);

    const eventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/events" });
    assert.equal(eventsResponse.statusCode, 200);
    assert.deepEqual(eventsResponse.json().events.map((event) => event.type), [
      "run.created",
      "run.session_resolved",
      "run.package_loaded",
      "run.permission_boundary_compiled"
    ]);
    assert.equal(eventsResponse.json().events[0].payload.productBusinessObjectsStored, undefined);

    const traceResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/trace" });
    assert.equal(traceResponse.statusCode, 200);
    assert.equal(traceResponse.json().events.length, 4);
    assert.equal(traceResponse.json().events[3].payload.runPermissionBoundaryId, createRunResponse.json().runPermissionBoundaryId);

    const auditResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/audit" });
    assert.equal(auditResponse.statusCode, 200);
    assert.equal(auditResponse.json().records[0].action, "run_permission_boundary.compiled");
    assert.equal(auditResponse.json().records[0].details.productBusinessObjectsStored, false);

    const permissionsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_test_http_1/permissions" });
    assert.equal(permissionsResponse.statusCode, 200);
    assert.equal(permissionsResponse.json().runPermissionBoundary.boundaryId, createRunResponse.json().runPermissionBoundaryId);
    assert.deepEqual(permissionsResponse.json().permissionDecisions, []);

    const missingEventsResponse = await app.inject({ method: "GET", url: "/waggle/v1/runs/run_missing/events" });
    assert.equal(missingEventsResponse.statusCode, 404);
    assert.equal(missingEventsResponse.json().error, "run_not_found");

    const productSubmittedBoundaryResponse = await app.inject({
      method: "POST",
      url: "/waggle/v1/sessions/session_test_http_1/runs",
      payload: {
        id: "run_test_http_rejected_boundary",
        runPermissionBoundaryId: "rpb_product_submitted"
      }
    });
    assert.equal(productSubmittedBoundaryResponse.statusCode, 400);
    assert.equal(productSubmittedBoundaryResponse.json().error, "invalid_run_request");
  } finally {
    await app.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});
