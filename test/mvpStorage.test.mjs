import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  beeloopMvpInitialMigration,
  beeloopMvpPostgresTables,
  createInMemoryMvpRepositories,
  storageMigrationPlan
} from "../packages/core/dist/storage/index.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

test("MVP Postgres schema covers required Phase 1 tables", () => {
  const tableNames = beeloopMvpPostgresTables.map((table) => table.name);

  for (const requiredTable of [
    "product_integrations",
    "agent_packages",
    "agent_package_versions",
    "agent_sessions",
    "agent_runs",
    "run_permission_snapshots",
    "tool_definitions",
    "tool_calls",
    "permission_decisions",
    "trace_events",
    "audit_records"
  ]) {
    assert.ok(tableNames.includes(requiredTable), requiredTable);
  }

  assert.equal(beeloopMvpInitialMigration.dialect, "postgresql");
  assert.equal(storageMigrationPlan.seedSource, "config/*.sample.v0.5.json");
});

test("in-memory MVP repositories store registry and run records by stable keys", async () => {
  const repositories = createInMemoryMvpRepositories();
  const productIntegration = readJson("../config/product-integration.sample.v0.5.json");
  const agentPackage = readJson("../examples/sample-agent-package/agent.package.json");
  const toolRegistry = readJson("../config/tool-registry.sample.v0.5.json");

  await repositories.productIntegrations.create(productIntegration);
  await repositories.agentPackages.create(agentPackage);
  await repositories.toolDefinitions.create(toolRegistry.tools[0]);

  assert.equal((await repositories.productIntegrations.get(productIntegration.productId))?.productId, productIntegration.productId);
  assert.equal((await repositories.agentPackages.get(agentPackage.packageId))?.packageId, agentPackage.packageId);
  assert.equal((await repositories.toolDefinitions.get(toolRegistry.tools[0].name))?.name, toolRegistry.tools[0].name);

  await repositories.agentSessions.create({
    id: "session_test_1",
    productId: productIntegration.productId,
    productSessionId: "product_session_1",
    workspaceId: "ws_test",
    actorUserId: "user_test",
    packageRef: { id: agentPackage.packageId, version: agentPackage.version },
    status: "active",
    environmentId: "env_test_1",
    createdAt: "2026-05-17T00:00:00.000Z",
    updatedAt: "2026-05-17T00:00:00.000Z"
  });

  await repositories.agentRuns.create({
    id: "run_test_1",
    sessionId: "session_test_1",
    productId: productIntegration.productId,
    workspaceId: "ws_test",
    actorUserId: "user_test",
    packageRef: { id: agentPackage.packageId, version: agentPackage.version },
    status: "created",
    inputRef: "input_ref_1",
    createdAt: "2026-05-17T00:00:00.000Z"
  });

  assert.equal((await repositories.agentRuns.get("run_test_1"))?.sessionId, "session_test_1");
});
