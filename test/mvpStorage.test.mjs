import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  waggleMvpInitialMigration,
  waggleMvpPostgresTables,
  waggleStorageProfileCoreTables,
  waggleStorageProfiles,
  capabilitiesForStorageDriver,
  createInMemoryMvpRepositories,
  defaultDesktopLocalStorageConfig,
  defaultServerStorageConfig,
  defaultStorageDriverForProfile,
  createPostgresStorageAdapter,
  createSqliteStorageAdapter,
  postgresServerExtensionTables,
  postgresStorageDriverPlan,
  runPermissionBoundariesTableContract,
  sqliteLocalExtensionTables,
  sqliteStorageDriverPlan,
  storageAdapterContractPlan,
  storageEnvironmentVariables,
  storageMigrationPlan,
  waggleMvpPostgresIndexDefinitions,
  waggleMvpPostgresInitialMigrationSql,
  waggleMvpPostgresSchemaContract,
  waggleMvpPostgresTableDefinitions,
  storageProfileSchemaIntentPlan,
  storageStartupValidationPlan,
  validateStorageRuntimeConfig
} from "../packages/core/dist/storage/index.js";
import { postgresServerStorageCapabilities, sqliteLocalStorageCapabilities } from "../packages/protocol/dist/index.js";

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

test("MVP Postgres schema covers required Phase 1 tables", () => {
  const tableNames = waggleMvpPostgresTables.map((table) => table.name);

  for (const requiredTable of [
    "product_integrations",
    "agent_packages",
    "agent_package_versions",
    "provider_installations",
    "projects",
    "project_agent_package_bindings",
    "project_capability_bindings",
    "provider_availability",
    "session_provider_profiles",
    "filesystem_bindings",
    "workspaces",
    "run_workspace_views",
    "workspace_snapshots",
    "workspace_file_operations",
    "agent_sessions",
    "agent_runs",
    "run_permission_boundaries",
    "run_provider_surfaces",
    "tool_definitions",
    "tool_calls",
    "provider_invocation_records",
    "context_fetch_records",
    "permission_decisions",
    "trace_events",
    "audit_records",
    "idempotency_keys",
    "run_queue",
    "worker_leases",
    "worker_heartbeats",
    "outbox_events",
    "callback_deliveries",
    "retention_records"
  ]) {
    assert.ok(tableNames.includes(requiredTable), requiredTable);
  }

  assert.equal(waggleMvpInitialMigration.dialect, "postgresql");
  assert.equal(storageMigrationPlan.seedSource, "config/*.sample.json");
});

test("MVP Postgres schema defines concrete P0 columns and indexes", () => {
  assert.equal(waggleMvpPostgresSchemaContract.dialect, "postgresql");
  assert.equal(waggleMvpPostgresSchemaContract.storesProductBusinessObjects, false);
  assert.equal(waggleMvpPostgresSchemaContract.sequenceInvariantIndex, "idx_trace_events_run_seq");

  const tableDefinitionsByName = new Map(waggleMvpPostgresTableDefinitions.map((table) => [table.name, table]));
  const boundaryTable = tableDefinitionsByName.get("run_permission_boundaries");
  assert.ok(boundaryTable);
  assert.deepEqual(boundaryTable.primaryKey, ["boundary_id"]);
  assert.equal(runPermissionBoundariesTableContract.primaryKey, "boundary_id");
  assert.deepEqual(runPermissionBoundariesTableContract.jsonColumns, ["allowed_tools", "ask_tools", "denied_tools", "confirmation_rules", "provider_rules", "sandbox_rules", "verification"]);
  assert.equal(runPermissionBoundariesTableContract.storageRecord, "RunPermissionBoundaryStorageRecord");
  for (const requiredBoundaryColumn of ["policy_hash", "tool_schema_hash", "package_hash", "boundary_hash", "expires_at", "status"]) {
    assert.ok(boundaryTable.columns.some((column) => column.name === requiredBoundaryColumn), requiredBoundaryColumn);
  }

  const traceTable = tableDefinitionsByName.get("trace_events");
  assert.ok(traceTable);
  for (const requiredTraceColumn of ["run_id", "sequence", "payload", "redaction_level", "timestamp"]) {
    assert.ok(traceTable.columns.some((column) => column.name === requiredTraceColumn), requiredTraceColumn);
  }

  const runQueueTable = tableDefinitionsByName.get("run_queue");
  assert.ok(runQueueTable);
  for (const requiredRunQueueColumn of ["run_id", "worker_profile", "status", "priority", "available_at", "lease_id", "attempts"]) {
    assert.ok(runQueueTable.columns.some((column) => column.name === requiredRunQueueColumn), requiredRunQueueColumn);
  }

  const projectTable = tableDefinitionsByName.get("projects");
  assert.ok(projectTable);
  for (const requiredProjectColumn of ["id", "display_name", "status", "external_provider", "external_ref", "policy", "metadata", "default_workspace_id"]) {
    assert.ok(projectTable.columns.some((column) => column.name === requiredProjectColumn), requiredProjectColumn);
  }
  assert.equal(projectTable.columns.some((column) => column.name === "kind"), false);
  assert.equal(projectTable.columns.some((column) => column.name === "source"), false);

  const filesystemBindingTable = tableDefinitionsByName.get("filesystem_bindings");
  assert.ok(filesystemBindingTable);
  for (const requiredFilesystemColumn of ["project_id", "capability_provider_id", "driver", "root_ref", "state_root_ref", "access_mode", "status"]) {
    assert.ok(filesystemBindingTable.columns.some((column) => column.name === requiredFilesystemColumn), requiredFilesystemColumn);
  }

  const projectCapabilityBindingTable = tableDefinitionsByName.get("project_capability_bindings");
  assert.ok(projectCapabilityBindingTable);
  for (const requiredCapabilityBindingColumn of ["project_id", "provider_id", "provider_installation_id", "capabilities", "config_ref", "config", "policy_overrides", "status"]) {
    assert.ok(projectCapabilityBindingTable.columns.some((column) => column.name === requiredCapabilityBindingColumn), requiredCapabilityBindingColumn);
  }

  const workspaceTable = tableDefinitionsByName.get("workspaces");
  assert.ok(workspaceTable);
  for (const requiredWorkspaceColumn of ["project_id", "root_uri", "state_root", "policy", "metadata", "access_mode"]) {
    assert.ok(workspaceTable.columns.some((column) => column.name === requiredWorkspaceColumn), requiredWorkspaceColumn);
  }

  const workerLeaseTable = tableDefinitionsByName.get("worker_leases");
  assert.ok(workerLeaseTable);
  for (const requiredWorkerLeaseColumn of ["worker_id", "run_id", "pool_id", "status", "expires_at", "heartbeat_at", "metadata"]) {
    assert.ok(workerLeaseTable.columns.some((column) => column.name === requiredWorkerLeaseColumn), requiredWorkerLeaseColumn);
  }

  const indexNames = waggleMvpPostgresIndexDefinitions.map((index) => index.name);
  for (const requiredIndex of ["idx_project_capability_bindings_project", "idx_provider_availability_installation_status", "idx_session_provider_profiles_session", "idx_run_provider_surfaces_run", "idx_rpb_run_id", "idx_agent_sessions_product_session", "idx_tool_calls_run_id", "idx_trace_events_run_seq", "idx_audit_records_run_id", "idx_idempotency_keys_scope_key", "idx_run_queue_status_available", "idx_worker_leases_expires_at", "idx_outbox_events_status_available", "idx_callback_deliveries_idempotency", "idx_retention_records_delete_after"]) {
    assert.ok(indexNames.includes(requiredIndex), requiredIndex);
  }

  const traceSequenceIndex = waggleMvpPostgresIndexDefinitions.find((index) => index.name === "idx_trace_events_run_seq");
  assert.deepEqual(traceSequenceIndex?.columns, ["run_id", "sequence"]);
  assert.equal(traceSequenceIndex?.unique, true);
});

test("MVP Postgres initial migration SQL renders P0 schema and indexes", () => {
  const migrationSource = readFileSync(new URL("../packages/core/src/storage/migrations/001_waggle_mvp.sql", import.meta.url), "utf8").replace(/\r\n/g, "\n");

  for (const requiredSnippet of [
    "CREATE TABLE IF NOT EXISTS product_integrations",
    "CREATE TABLE IF NOT EXISTS project_capability_bindings",
    "CREATE TABLE IF NOT EXISTS agent_runs",
    "CREATE TABLE IF NOT EXISTS run_permission_boundaries",
    "CREATE TABLE IF NOT EXISTS idempotency_keys",
    "CREATE TABLE IF NOT EXISTS run_queue",
    "CREATE TABLE IF NOT EXISTS worker_leases",
    "CREATE TABLE IF NOT EXISTS outbox_events",
    "CREATE TABLE IF NOT EXISTS callback_deliveries",
    "allowed_tools jsonb NOT NULL DEFAULT '[]'::jsonb",
    "policy_hash text NOT NULL",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_trace_events_run_seq ON trace_events (run_id, sequence);",
    "CREATE INDEX IF NOT EXISTS idx_audit_records_run_id ON audit_records (run_id);",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_idempotency_keys_scope_key ON idempotency_keys (scope, key);",
    "CREATE INDEX IF NOT EXISTS idx_run_queue_status_available ON run_queue (status, available_at);",
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_callback_deliveries_idempotency ON callback_deliveries (idempotency_key);"
  ]) {
    assert.ok(waggleMvpPostgresInitialMigrationSql.includes(requiredSnippet), requiredSnippet);
  }

  assert.equal(waggleMvpInitialMigration.sql, waggleMvpPostgresInitialMigrationSql);
  assert.ok(waggleMvpInitialMigration.requiredIndexes.includes("idx_trace_events_run_seq"));
  assert.ok(migrationSource.includes("Source-aligned with packages/core/src/storage/postgres-schema.ts"));
  assert.ok(migrationSource.includes(waggleMvpPostgresInitialMigrationSql));
  assert.ok(migrationSource.includes("CREATE UNIQUE INDEX IF NOT EXISTS idx_trace_events_run_seq ON trace_events (run_id, sequence);"));
  assert.ok(migrationSource.includes("tool_schema_hash text"));
});

test("in-memory MVP repositories store registry and run records by stable keys", async () => {
  const repositories = createInMemoryMvpRepositories();
  const productIntegration = readJson("../config/product-integration.sample.json");
  const agentPackage = readJson("../examples/sample-agent-package/agent.package.json");
  const toolRegistry = readJson("../config/tool-registry.sample.json");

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

  await repositories.runPermissionBoundaries.create({
    kind: "RunPermissionBoundaryStorageRecord",
    boundaryId: "rpb_test_1",
    runId: "run_test_1",
    sessionId: "session_test_1",
    packageId: agentPackage.packageId,
    productId: productIntegration.productId,
    workspaceId: "ws_test",
    actorUserId: "user_test",
    packageVersion: agentPackage.version,
    environmentRef: "env_test_1",
    allowedTools: ["sample.read"],
    deniedTools: [],
    askTools: [],
    confirmationRules: [],
    sandboxRules: [],
    auditRequired: true,
    policyHash: "policy_hash_test",
    toolSchemaHash: "tool_schema_hash_test",
    packageHash: "package_hash_test",
    boundaryHash: "boundary_hash_test",
    verification: { mode: "none" },
    status: "active",
    compiledAt: "2026-05-17T00:00:00.000Z",
    expiresAt: "2026-05-17T00:15:00.000Z"
  });

  assert.equal((await repositories.agentRuns.get("run_test_1"))?.sessionId, "session_test_1");
  assert.equal((await repositories.runPermissionBoundaries.get("rpb_test_1"))?.boundaryHash, "boundary_hash_test");
});

test("in-memory MVP repositories store durable coordination records by stable keys", async () => {
  const repositories = createInMemoryMvpRepositories();
  const now = "2026-05-17T00:00:00.000Z";
  const later = "2026-05-17T01:00:00.000Z";

  await repositories.idempotencyKeys.create({
    id: "create_run:idem_1",
    scope: "create_run",
    key: "idem_1",
    requestHash: "hash_1",
    status: "pending",
    expiresAt: later,
    createdAt: now,
    updatedAt: now
  });
  await repositories.runQueue.create({
    id: "queue_run_1",
    runId: "run_test_1",
    sessionId: "session_test_1",
    productId: "sample-product",
    workspaceId: "ws_test",
    workerProfile: "product_api",
    status: "queued",
    priority: 0,
    availableAt: now,
    attempts: 0,
    createdAt: now,
    updatedAt: now
  });
  await repositories.workerLeases.create({
    id: "lease_1",
    workerId: "worker_1",
    runId: "run_test_1",
    poolId: "runner-product-api",
    status: "active",
    acquiredAt: now,
    expiresAt: later,
    heartbeatAt: now,
    metadata: {}
  });
  await repositories.workerHeartbeats.create({
    id: "heartbeat_1",
    workerId: "worker_1",
    poolId: "runner-product-api",
    status: "healthy",
    activeRunIds: ["run_test_1"],
    capacity: { maxConcurrentRuns: 1 },
    observedAt: now
  });
  await repositories.outboxEvents.create({
    id: "outbox_1",
    aggregateType: "run",
    aggregateId: "run_test_1",
    eventType: "run.created",
    payload: { runId: "run_test_1" },
    status: "pending",
    availableAt: now,
    attempts: 0,
    createdAt: now,
    updatedAt: now
  });
  await repositories.callbackDeliveries.create({
    id: "callback_1",
    outboxEventId: "outbox_1",
    productId: "sample-product",
    runId: "run_test_1",
    status: "pending",
    idempotencyKey: "callback:outbox_1",
    attempts: 0,
    nextAttemptAt: now,
    createdAt: now,
    updatedAt: now
  });
  await repositories.retentionRecords.create({
    id: "retention_run_1",
    subjectType: "run",
    subjectId: "run_test_1",
    retentionClass: "standard",
    deleteAfter: later,
    status: "active",
    createdAt: now,
    updatedAt: now
  });

  assert.equal((await repositories.idempotencyKeys.get("create_run:idem_1"))?.requestHash, "hash_1");
  assert.equal((await repositories.runQueue.get("queue_run_1"))?.status, "queued");
  assert.equal((await repositories.workerLeases.get("lease_1"))?.workerId, "worker_1");
  assert.deepEqual((await repositories.workerHeartbeats.get("heartbeat_1"))?.activeRunIds, ["run_test_1"]);
  assert.equal((await repositories.outboxEvents.get("outbox_1"))?.eventType, "run.created");
  assert.equal((await repositories.callbackDeliveries.get("callback_1"))?.idempotencyKey, "callback:outbox_1");
  assert.equal((await repositories.retentionRecords.get("retention_run_1"))?.retentionClass, "standard");
});

test("storage profiles allow either SQLite or PostgreSQL while drivers define capabilities", () => {
  assert.equal(defaultStorageDriverForProfile("desktop-local"), "sqlite");
  assert.equal(defaultStorageDriverForProfile("developer-lite"), "sqlite");
  assert.equal(defaultStorageDriverForProfile("developer-server"), "sqlite");
  assert.equal(defaultStorageDriverForProfile("server"), "sqlite");
  for (const profile of waggleStorageProfiles) {
    assert.deepEqual(profile.supportedDrivers, ["sqlite", "postgres"]);
  }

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
  const profiles = waggleStorageProfiles.map((profile) => profile.profile);
  assert.deepEqual(profiles, ["desktop-local", "developer-lite", "developer-server", "server"]);

  for (const requiredCoreTable of [
    "product_integrations",
    "agent_packages",
    "agent_sessions",
    "agent_session_messages",
    "agent_runs",
    "run_permission_boundaries",
    "tool_calls",
    "permission_decisions",
    "trace_events",
    "audit_records",
    "artifact_refs"
  ]) {
    assert.ok(waggleStorageProfileCoreTables.includes(requiredCoreTable), requiredCoreTable);
  }

  assert.ok(sqliteLocalExtensionTables.includes("local_worker_processes"));
  assert.ok(sqliteLocalExtensionTables.includes("secure_key_refs"));
  assert.ok(postgresServerExtensionTables.includes("worker_leases"));
  assert.ok(postgresServerExtensionTables.includes("run_queue"));
  assert.ok(postgresServerExtensionTables.includes("outbox_events"));
  assert.ok(postgresServerExtensionTables.includes("callback_deliveries"));
  assert.ok(postgresServerExtensionTables.includes("idempotency_keys"));
  assert.ok(postgresServerExtensionTables.includes("retention_records"));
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
  assert.equal(defaultServerStorageConfig.postgres?.urlEnv, "WAGGLE_DATABASE_URL");

  assert.equal(storageEnvironmentVariables.profile, "WAGGLE_PROFILE");
  assert.equal(storageEnvironmentVariables.driver, "WAGGLE_STORAGE_DRIVER");
  assert.equal(storageEnvironmentVariables.sqliteFile, "WAGGLE_SQLITE_FILE");
  assert.equal(storageEnvironmentVariables.postgresUrl, "WAGGLE_DATABASE_URL");

  assert.equal(validateStorageRuntimeConfig(defaultDesktopLocalStorageConfig).valid, true);
  assert.equal(validateStorageRuntimeConfig(defaultServerStorageConfig).valid, true);
  assert.equal(storageStartupValidationPlan.storageDriverIndependentFromProfile, true);
  assert.equal(storageStartupValidationPlan.sqliteRequiresSingleWriter, true);

  const invalidServer = validateStorageRuntimeConfig({ profile: "server", driver: "sqlite", explicitOverride: false, sqlite: defaultDesktopLocalStorageConfig.sqlite });
  assert.equal(invalidServer.valid, true);
});

test("RunTraceEvent repository serializes concurrent append sequences per Run", async () => {
  const repositories = createInMemoryMvpRepositories();
  const runId = "run_trace_sequence_concurrency_1";
  const appended = await Promise.all(Array.from({ length: 64 }, (_, index) => repositories.traceEvents.append({
    runId,
    type: index % 2 === 0 ? "message.delta" : "workspace.operation.recorded",
    timestamp: new Date(Date.parse("2026-07-22T00:00:00.000Z") + index).toISOString(),
    actor: index % 2 === 0 ? "runtime" : "tool",
    payload: { index },
    redactionLevel: "partial"
  })));

  const persisted = (await repositories.traceEvents.list()).filter((event) => event.runId === runId).sort((left, right) => left.sequence - right.sequence);
  assert.deepEqual(persisted.map((event) => event.sequence), Array.from({ length: 64 }, (_, index) => index + 1));
  assert.equal(new Set(persisted.map((event) => event.id)).size, 64);
  assert.equal(new Set(appended.map((event) => event.sequence)).size, 64);

  await repositories.traceEvents.create({
    id: "trace_other_run_terminal",
    runId: "run_trace_sequence_other",
    type: "run.succeeded",
    sequence: 1,
    timestamp: "2026-07-22T00:01:00.000Z",
    actor: "runtime",
    payload: {},
    redactionLevel: "partial"
  });
  assert.equal((await repositories.traceEvents.query({ runIds: [runId] })).length, 64);
  assert.deepEqual((await repositories.traceEvents.query({ types: ["run.succeeded"] })).map((event) => event.id), ["trace_other_run_terminal"]);
  assert.deepEqual(await repositories.traceEvents.query({ runIds: [] }), []);
});

test("AgentRun repository allows exactly one concurrent terminal transition", async () => {
  const repositories = createInMemoryMvpRepositories();
  const run = {
    id: "run_terminal_cas_memory_1",
    sessionId: "session_terminal_cas_memory_1",
    productId: "sample-product",
    workspaceId: "workspace_terminal_cas_memory_1",
    actorUserId: "user_terminal_cas_memory_1",
    packageRef: { id: "sample.assistant", version: "0.7.0" },
    status: "running",
    createdAt: "2026-07-22T00:00:00.000Z",
    startedAt: "2026-07-22T00:00:01.000Z",
    updatedAt: "2026-07-22T00:00:01.000Z"
  };
  await repositories.agentRuns.create(run);
  const candidates = [
    { ...run, status: "cancelled", failure: { code: "run_cancelled", category: "cancelled", reason: "test cancel", retryable: false }, completedAt: "2026-07-22T00:00:02.000Z", updatedAt: "2026-07-22T00:00:02.000Z" },
    { ...run, status: "expired", failure: { code: "run_expired", category: "expired", reason: "test timeout", retryable: true }, completedAt: "2026-07-22T00:00:03.000Z", updatedAt: "2026-07-22T00:00:03.000Z" }
  ];
  const transitions = await Promise.all(candidates.map((candidate) => repositories.agentRuns.transitionToTerminal(candidate)));
  assert.equal(transitions.filter((transition) => transition.transitioned).length, 1);
  assert.equal(new Set(transitions.map((transition) => transition.record?.status)).size, 1);
});

test("SQLite storage adapter uses real node:sqlite driver and persists repository records", async () => {
  const tempDir = mkdtempSync(join(tmpdir(), "waggle-sqlite-"));
  const dbPath = join(tempDir, "waggle.local.db");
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

    const productIntegration = readJson("../config/product-integration.sample.json");
    await adapter.repositories.productIntegrations.create(productIntegration);
    assert.equal((await adapter.repositories.productIntegrations.get(productIntegration.productId))?.productId, productIntegration.productId);
    assert.equal(await adapter.transaction(async (tx) => tx.driver), "sqlite");
    assert.equal(await adapter.transaction(async () => {
      await adapter.repositories.agentPackages.create(readJson("../examples/sample-agent-package/agent.package.json"));
      return (await adapter.repositories.agentPackages.get("sample.assistant"))?.packageId;
    }), "sample.assistant");

    const traceRunId = "run_sqlite_trace_sequence_1";
    await adapter.repositories.traceEvents.create({
      id: "trace_sqlite_seed",
      runId: traceRunId,
      sequence: 7,
      type: "run.created",
      timestamp: "2026-07-22T00:00:00.000Z",
      actor: "control_plane",
      payload: {},
      redactionLevel: "partial"
    });
    const appended = await Promise.all(Array.from({ length: 64 }, (_, index) => adapter.repositories.traceEvents.append({
      runId: traceRunId,
      type: "message.delta",
      timestamp: new Date(Date.parse("2026-07-22T00:00:01.000Z") + index).toISOString(),
      actor: "runtime",
      payload: { index },
      redactionLevel: "partial"
    })));
    assert.deepEqual(appended.map((event) => event.sequence).sort((left, right) => left - right), Array.from({ length: 64 }, (_, index) => index + 8));
    assert.equal(new Set(appended.map((event) => event.id)).size, 64);
    const replayInput = {
      id: "trace_sqlite_idempotent",
      runId: traceRunId,
      type: "message.completed",
      timestamp: "2026-07-22T00:01:00.000Z",
      actor: "runtime",
      payload: {},
      redactionLevel: "partial"
    };
    const firstReplay = await adapter.repositories.traceEvents.append(replayInput);
    const secondReplay = await adapter.repositories.traceEvents.append(replayInput);
    assert.deepEqual(secondReplay, firstReplay);
    await adapter.repositories.traceEvents.create({ ...replayInput, id: "trace_sqlite_other_run", runId: "run_sqlite_other", sequence: 1 });
    const queried = await adapter.repositories.traceEvents.query({ runIds: [traceRunId], types: ["message.completed"] });
    assert.deepEqual(queried.map((event) => event.id), ["trace_sqlite_idempotent"]);
    assert.deepEqual(await adapter.repositories.traceEvents.query({ types: [] }), []);

    const terminalRun = {
      id: "run_terminal_cas_sqlite_1",
      sessionId: "session_terminal_cas_sqlite_1",
      productId: "sample-product",
      workspaceId: "workspace_terminal_cas_sqlite_1",
      actorUserId: "user_terminal_cas_sqlite_1",
      packageRef: { id: "sample.assistant", version: "0.7.0" },
      status: "running",
      createdAt: "2026-07-22T00:00:00.000Z",
      startedAt: "2026-07-22T00:00:01.000Z",
      updatedAt: "2026-07-22T00:00:01.000Z"
    };
    await adapter.repositories.agentRuns.create(terminalRun);
    const terminalTransitions = await Promise.all([
      adapter.repositories.agentRuns.transitionToTerminal({ ...terminalRun, status: "cancelled", failure: { code: "run_cancelled", category: "cancelled", reason: "test cancel", retryable: false }, completedAt: "2026-07-22T00:00:02.000Z", updatedAt: "2026-07-22T00:00:02.000Z" }),
      adapter.repositories.agentRuns.transitionToTerminal({ ...terminalRun, status: "expired", failure: { code: "run_expired", category: "expired", reason: "test timeout", retryable: true }, completedAt: "2026-07-22T00:00:03.000Z", updatedAt: "2026-07-22T00:00:03.000Z" })
    ]);
    assert.equal(terminalTransitions.filter((transition) => transition.transitioned).length, 1);
    assert.equal(new Set(terminalTransitions.map((transition) => transition.record?.status)).size, 1);

    await adapter.close();
    await adapter.connect();
    await adapter.migrate();
    assert.equal((await adapter.repositories.productIntegrations.get(productIntegration.productId))?.productId, productIntegration.productId);
    assert.equal((await adapter.repositories.traceEvents.get("trace_sqlite_idempotent"))?.sequence, firstReplay.sequence);
    assert.equal((await adapter.repositories.agentRuns.get("run_terminal_cas_sqlite_1"))?.status, terminalTransitions[0].record.status);
  } finally {
    await adapter.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test("PostgreSQL storage adapter uses pg driver and fails closed without database URL", async () => {
  assert.equal(postgresStorageDriverPlan.driver, "pg");
  assert.equal(postgresStorageDriverPlan.initialMigrationId, "001_waggle_mvp");
  assert.equal(postgresStorageDriverPlan.migrationLock, "pg_advisory_lock");
  assert.equal(postgresStorageDriverPlan.migrationSource, "waggleMvpPostgresInitialMigrationSql");
  assert.equal(postgresStorageDriverPlan.storesRepositoryPayloadsAs, "jsonb");
  assert.ok(postgresStorageDriverPlan.distributedCoordination.includes("idempotency_keys"));
  assert.ok(postgresStorageDriverPlan.distributedCoordination.includes("callback_deliveries"));
  assert.ok(postgresStorageDriverPlan.distributedCoordination.includes("retention_records"));
  const postgresConfig = defaultServerStorageConfig.postgres;
  assert.ok(postgresConfig);
  const adapter = createPostgresStorageAdapter(postgresConfig, { env: {} });

  assert.equal((await adapter.health()).status, "unavailable");
  await assert.rejects(() => adapter.connect(), /WAGGLE_DATABASE_URL/);
});
