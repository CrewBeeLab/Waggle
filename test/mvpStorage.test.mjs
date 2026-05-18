import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  beeloopMvpInitialMigration,
  beeloopMvpPostgresTables,
  beeloopStorageProfileCoreTables,
  beeLoopStorageProfiles,
  capabilitiesForStorageDriver,
  createInMemoryMvpRepositories,
  defaultDesktopLocalStorageConfig,
  defaultServerStorageConfig,
  defaultStorageDriverForProfile,
  createPostgresStorageAdapter,
  createSqliteStorageAdapter,
  postgresServerExtensionTables,
  postgresStorageDriverPlan,
  sqliteLocalExtensionTables,
  sqliteStorageDriverPlan,
  storageAdapterContractPlan,
  storageEnvironmentVariables,
  storageMigrationPlan,
  storageProfileSchemaIntentPlan,
  storageStartupValidationPlan,
  validateStorageRuntimeConfig
} from "../packages/core/dist/storage/index.js";
import { postgresServerStorageCapabilities, sqliteLocalStorageCapabilities } from "../packages/sdk/dist/index.js";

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

test("storage profiles separate local SQLite and server PostgreSQL capabilities", () => {
  assert.equal(defaultStorageDriverForProfile("desktop-local"), "sqlite");
  assert.equal(defaultStorageDriverForProfile("developer-lite"), "sqlite");
  assert.equal(defaultStorageDriverForProfile("developer-server"), "postgres");
  assert.equal(defaultStorageDriverForProfile("server"), "postgres");

  assert.equal(sqliteLocalStorageCapabilities.level, 1);
  assert.equal(sqliteLocalStorageCapabilities.supportsSingleWriterQueue, true);
  assert.equal(sqliteLocalStorageCapabilities.supportsRunQueue, "local");
  assert.equal(sqliteLocalStorageCapabilities.supportsMultiControlPlaneInstances, false);

  assert.equal(postgresServerStorageCapabilities.level, 2);
  assert.equal(postgresServerStorageCapabilities.supportsRunQueue, "distributed");
  assert.equal(postgresServerStorageCapabilities.supportsWorkerLeases, "distributed");
  assert.equal(postgresServerStorageCapabilities.supportsMultiControlPlaneInstances, true);
  assert.deepEqual(capabilitiesForStorageDriver("sqlite"), sqliteLocalStorageCapabilities);
  assert.deepEqual(capabilitiesForStorageDriver("postgres"), postgresServerStorageCapabilities);
});

test("storage profile contracts keep one core model with profile-specific capabilities", () => {
  const profiles = beeLoopStorageProfiles.map((profile) => profile.profile);
  assert.deepEqual(profiles, ["desktop-local", "developer-lite", "developer-server", "server"]);

  for (const requiredCoreTable of [
    "product_integrations",
    "agent_packages",
    "agent_sessions",
    "agent_session_messages",
    "agent_runs",
    "run_permission_snapshots",
    "tool_calls",
    "permission_decisions",
    "trace_events",
    "audit_records",
    "artifact_refs"
  ]) {
    assert.ok(beeloopStorageProfileCoreTables.includes(requiredCoreTable), requiredCoreTable);
  }

  assert.ok(sqliteLocalExtensionTables.includes("local_worker_processes"));
  assert.ok(sqliteLocalExtensionTables.includes("secure_key_refs"));
  assert.ok(postgresServerExtensionTables.includes("worker_leases"));
  assert.ok(postgresServerExtensionTables.includes("run_queue"));
  assert.ok(postgresServerExtensionTables.includes("outbox_events"));
  assert.ok(postgresServerExtensionTables.includes("idempotency_keys"));
  assert.ok(postgresServerExtensionTables.includes("tenant_settings"));
  assert.equal(storageProfileSchemaIntentPlan.sqliteJsonStrategy, "text_column_json_string");
  assert.equal(storageProfileSchemaIntentPlan.postgresJsonStrategy, "jsonb");
  assert.equal(storageProfileSchemaIntentPlan.idempotencyRequiredForExternalCreateRun, true);

  assert.deepEqual(storageAdapterContractPlan.supportedDrivers, ["memory", "sqlite", "postgres"]);
  assert.equal(storageAdapterContractPlan.adapterDriverImports.sqlite, "node:sqlite");
  assert.equal(storageAdapterContractPlan.adapterDriverImports.postgres, "pg");
  assert.ok(storageAdapterContractPlan.coreBusinessModulesMustNotImport.includes("pg"));
  assert.ok(storageAdapterContractPlan.coreBusinessModulesMustNotImport.includes("better-sqlite3"));
});

test("storage runtime config validates profile driver and secret-safe environment contract", () => {
  assert.equal(defaultDesktopLocalStorageConfig.profile, "desktop-local");
  assert.equal(defaultDesktopLocalStorageConfig.driver, "sqlite");
  assert.equal(defaultDesktopLocalStorageConfig.sqlite?.singleWriter, true);
  assert.equal(defaultServerStorageConfig.profile, "server");
  assert.equal(defaultServerStorageConfig.driver, "postgres");
  assert.equal(defaultServerStorageConfig.postgres?.urlEnv, "BEELOOP_DATABASE_URL");

  assert.equal(storageEnvironmentVariables.profile, "BEELOOP_PROFILE");
  assert.equal(storageEnvironmentVariables.driver, "BEELOOP_STORAGE_DRIVER");
  assert.equal(storageEnvironmentVariables.sqliteFile, "BEELOOP_SQLITE_FILE");
  assert.equal(storageEnvironmentVariables.postgresUrl, "BEELOOP_DATABASE_URL");

  assert.equal(validateStorageRuntimeConfig(defaultDesktopLocalStorageConfig).valid, true);
  assert.equal(validateStorageRuntimeConfig(defaultServerStorageConfig).valid, true);
  assert.equal(storageStartupValidationPlan.serverProfileRequiresPostgres, true);
  assert.equal(storageStartupValidationPlan.sqliteRequiresSingleWriter, true);

  const invalidServer = validateStorageRuntimeConfig({ profile: "server", driver: "sqlite", explicitOverride: false, sqlite: defaultDesktopLocalStorageConfig.sqlite });
  assert.equal(invalidServer.valid, false);
  assert.ok(invalidServer.errors.includes("server profile requires PostgreSQL storage"));
});

test("SQLite storage adapter uses real node:sqlite driver and persists repository records", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "beeloop-sqlite-"));
  const dbPath = join(tempDir, "beeloop.local.db");
  const adapter = createSqliteStorageAdapter({
    file: dbPath,
    wal: true,
    busyTimeoutMs: 5000,
    checkpoint: { mode: "passive", intervalMs: 30000 },
    singleWriter: true
  });

  try {
    assert.equal(sqliteStorageDriverPlan.driver, "node:sqlite");
    await adapter.connect();
    assert.equal((await adapter.health()).status, "healthy");
    assert.equal((await adapter.migrate()).status, "applied");

    const productIntegration = readJson("../config/product-integration.sample.v0.5.json");
    await adapter.repositories.productIntegrations.create(productIntegration);
    assert.equal((await adapter.repositories.productIntegrations.get(productIntegration.productId))?.productId, productIntegration.productId);
    assert.equal(await adapter.transaction(async (tx) => tx.driver), "sqlite");
    assert.equal(await adapter.transaction(async () => {
      await adapter.repositories.agentPackages.create(readJson("../examples/sample-agent-package/agent.package.json"));
      return (await adapter.repositories.agentPackages.get("sample.assistant"))?.packageId;
    }), "sample.assistant");

    await adapter.close();
    await adapter.connect();
    await adapter.migrate();
    assert.equal((await adapter.repositories.productIntegrations.get(productIntegration.productId))?.productId, productIntegration.productId);
  } finally {
    await adapter.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("PostgreSQL storage adapter uses pg driver and fails closed without database URL", async () => {
  assert.equal(postgresStorageDriverPlan.driver, "pg");
  const postgresConfig = defaultServerStorageConfig.postgres;
  assert.ok(postgresConfig);
  const adapter = createPostgresStorageAdapter(postgresConfig, { env: {} });

  assert.equal((await adapter.health()).status, "unavailable");
  await assert.rejects(() => adapter.connect(), /BEELOOP_DATABASE_URL/);
});
