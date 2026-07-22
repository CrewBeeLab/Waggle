import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import type { AgentRunRecord, RunTraceEvent, StorageHealth, StorageMigrationInput, StorageMigrationResult, WaggleProfile } from "@crewbeelab/waggle-protocol";
import type { SqliteStorageConfig } from "../../config.js";
import { sqliteLocalStorageCapabilities } from "../../profile.js";
import type { WaggleRepository, WaggleRepositories } from "../../repositories.js";
import type { AppendRunTraceEventInput, RunTraceEventQuery, RunTraceEventRepository } from "../../run-trace-event-repository.js";
import type { AgentRunStateRepository, AgentRunStateTransitionResult } from "../../agent-run-state-repository.js";
import type { StorageAdapter, StorageTransaction, TransactionOptions } from "../../adapter.js";
import { createRepositorySetWithFactory, type RepositoryKeyOf } from "../../repository-set.js";
import { LocalWriteQueue } from "../local-write-queue.js";
import { waggleInitialMigration } from "../../migration.js";

const sqliteRepositoryRecordsSql = `
CREATE TABLE IF NOT EXISTS waggle_repository_records (
  repository_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (repository_id, record_id)
);
`;

const sqliteTraceSequenceLookupIndexSql = `
CREATE INDEX IF NOT EXISTS idx_waggle_repository_trace_run_sequence
ON waggle_repository_records (json_extract(payload_json, '$.runId'), CAST(json_extract(payload_json, '$.sequence') AS INTEGER))
WHERE repository_id = 'trace_events';
`;

const sqliteTraceTypeTimestampLookupIndexSql = `
CREATE INDEX IF NOT EXISTS idx_waggle_repository_trace_type_timestamp
ON waggle_repository_records (json_extract(payload_json, '$.type'), json_extract(payload_json, '$.timestamp'), record_id)
WHERE repository_id = 'trace_events';
`;

const sqliteMigrationHistorySql = `
CREATE TABLE IF NOT EXISTS schema_migration_history (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL,
  driver TEXT NOT NULL
);
`;

function readColumnText(row: unknown, columnName: string): string | undefined {
  if (typeof row !== "object" || row === null || !(columnName in row)) {
    return undefined;
  }
  const value = (row as Record<string, unknown>)[columnName];
  return typeof value === "string" ? value : undefined;
}

function readColumnNumber(row: unknown, columnName: string): number | undefined {
  if (typeof row !== "object" || row === null || !(columnName in row)) {
    return undefined;
  }
  const value = (row as Record<string, unknown>)[columnName];
  return typeof value === "number" ? value : undefined;
}

class SqliteJsonRepository<TEntity> implements WaggleRepository<TEntity> {
  constructor(readonly id: string, readonly keyOf: RepositoryKeyOf<TEntity>, protected readonly database: () => DatabaseSync, protected readonly writeQueue: LocalWriteQueue, protected readonly inTransaction: () => boolean) {}

  async create(input: TEntity) {
    return this.upsert(input);
  }

  async upsert(input: TEntity) {
    const write = async () => {
      const recordId = this.keyOf(input);
      const now = new Date().toISOString();
      const existing = this.getPayloadStatement().get(this.id, recordId);
      this.upsertStatement().run(this.id, recordId, JSON.stringify(input), now, now);
      return { id: recordId, status: existing === undefined ? "created" : "updated" } as const;
    };
    return this.inTransaction() ? write() : this.writeQueue.enqueue(`${this.id}.upsert`, write);
  }

  async get(id: string): Promise<TEntity | undefined> {
    const row = this.getPayloadStatement().get(this.id, id);
    const payload = readColumnText(row, "payload_json");
    return payload === undefined ? undefined : JSON.parse(payload) as TEntity;
  }

  async list(): Promise<readonly TEntity[]> {
    return this.listPayloadsStatement().all(this.id).flatMap((row) => {
      const payload = readColumnText(row, "payload_json");
      return payload === undefined ? [] : [JSON.parse(payload) as TEntity];
    });
  }

  private upsertStatement(): StatementSync {
    return this.database().prepare(`
      INSERT INTO waggle_repository_records (repository_id, record_id, payload_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(repository_id, record_id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at
    `);
  }

  private getPayloadStatement(): StatementSync {
    return this.database().prepare("SELECT payload_json FROM waggle_repository_records WHERE repository_id = ? AND record_id = ?");
  }

  private listPayloadsStatement(): StatementSync {
    return this.database().prepare("SELECT payload_json FROM waggle_repository_records WHERE repository_id = ? ORDER BY record_id ASC");
  }
}

class SqliteAgentRunStateRepository extends SqliteJsonRepository<AgentRunRecord> implements AgentRunStateRepository {
  transitionToRunning(input: AgentRunRecord): Promise<AgentRunStateTransitionResult> {
    if (input.status !== "running") throw new Error(`AgentRun running transition requires running status: ${input.status}`);
    return this.transition(input, ["worker_scheduled"]);
  }

  transitionToTerminal(input: AgentRunRecord, fromStatuses?: readonly AgentRunRecord["status"][]): Promise<AgentRunStateTransitionResult> {
    if (!isTerminalRunStatus(input.status)) throw new Error(`AgentRun terminal transition requires a terminal status: ${input.status}`);
    return this.transition(input, fromStatuses);
  }

  private async transition(input: AgentRunRecord, fromStatuses?: readonly AgentRunRecord["status"][]): Promise<AgentRunStateTransitionResult> {
    const transition = () => {
      const current = this.read(input.id);
      if (current === undefined || isTerminalRunStatus(current.status) || (fromStatuses !== undefined && !fromStatuses.includes(current.status))) return { record: current, transitioned: false };
      const now = new Date().toISOString();
      this.database().prepare(`
        UPDATE waggle_repository_records
        SET payload_json = ?, updated_at = ?
        WHERE repository_id = ? AND record_id = ?
      `).run(JSON.stringify(input), now, this.id, input.id);
      return { record: input, transitioned: true };
    };
    if (this.inTransaction()) return transition();
    return this.writeQueue.enqueue(`${this.id}.transition`, async () => {
      const database = this.database();
      database.exec("BEGIN IMMEDIATE");
      try {
        const result = transition();
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    });
  }

  private read(id: string): AgentRunRecord | undefined {
    const row = this.database().prepare("SELECT payload_json FROM waggle_repository_records WHERE repository_id = ? AND record_id = ?").get(this.id, id);
    const payload = readColumnText(row, "payload_json");
    return payload === undefined ? undefined : JSON.parse(payload) as AgentRunRecord;
  }
}

class SqliteRunTraceEventRepository extends SqliteJsonRepository<RunTraceEvent> implements RunTraceEventRepository {
  async append(input: AppendRunTraceEventInput): Promise<RunTraceEvent> {
    const append = () => {
      if (input.id !== undefined) {
        const existing = this.read(input.id);
        if (existing !== undefined) return existing;
      }
      const row = this.database().prepare(`
        SELECT COALESCE(MAX(CAST(json_extract(payload_json, '$.sequence') AS INTEGER)), 0) AS sequence
        FROM waggle_repository_records
        WHERE repository_id = ? AND json_extract(payload_json, '$.runId') = ?
      `).get(this.id, input.runId);
      const sequence = (readColumnNumber(row, "sequence") ?? 0) + 1;
      const event: RunTraceEvent = { ...input, id: input.id ?? traceEventId(input.runId, sequence), sequence };
      const now = new Date().toISOString();
      this.database().prepare(`
        INSERT INTO waggle_repository_records (repository_id, record_id, payload_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(repository_id, record_id) DO NOTHING
      `).run(this.id, event.id, JSON.stringify(event), now, now);
      return this.read(event.id) ?? event;
    };
    if (this.inTransaction()) return append();
    return this.writeQueue.enqueue(`${this.id}.append`, async () => {
      const database = this.database();
      database.exec("BEGIN IMMEDIATE");
      try {
        const event = append();
        database.exec("COMMIT");
        return event;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    });
  }

  async query(input: RunTraceEventQuery): Promise<readonly RunTraceEvent[]> {
    if (input.runIds?.length === 0 || input.types?.length === 0) return [];
    const values: Array<string | number> = [this.id];
    const predicates = ["repository_id = ?"];
    if (input.runIds !== undefined) {
      predicates.push(`json_extract(payload_json, '$.runId') IN (${input.runIds.map(() => "?").join(", ")})`);
      values.push(...input.runIds);
    }
    if (input.types !== undefined) {
      predicates.push(`json_extract(payload_json, '$.type') IN (${input.types.map(() => "?").join(", ")})`);
      values.push(...input.types);
    }
    if (input.afterSequence !== undefined) {
      predicates.push("CAST(json_extract(payload_json, '$.sequence') AS INTEGER) > ?");
      values.push(input.afterSequence);
    }
    const rows = this.database().prepare(`
      SELECT payload_json FROM waggle_repository_records
      WHERE ${predicates.join(" AND ")}
      ORDER BY json_extract(payload_json, '$.runId') ASC,
        CAST(json_extract(payload_json, '$.sequence') AS INTEGER) ASC,
        record_id ASC
    `).all(...values);
    return rows.flatMap((row) => {
      const payload = readColumnText(row, "payload_json");
      return payload === undefined ? [] : [JSON.parse(payload) as RunTraceEvent];
    });
  }

  private read(id: string): RunTraceEvent | undefined {
    const row = this.database().prepare("SELECT payload_json FROM waggle_repository_records WHERE repository_id = ? AND record_id = ?").get(this.id, id);
    const payload = readColumnText(row, "payload_json");
    return payload === undefined ? undefined : JSON.parse(payload) as RunTraceEvent;
  }
}

export class SqliteStorageAdapter implements StorageAdapter {
  readonly id = "sqlite-storage-adapter";
  readonly driver = "sqlite";
  readonly profile: WaggleProfile;
  readonly capabilities = sqliteLocalStorageCapabilities;
  readonly writeQueue = new LocalWriteQueue();
  readonly repositories: WaggleRepositories;
  #database: DatabaseSync | undefined;
  #transactionDepth = 0;

  constructor(readonly config: SqliteStorageConfig, readonly options: CreateSqliteStorageAdapterOptions = {}) {
    this.profile = options.profile ?? "desktop-local";
    this.repositories = createRepositorySetWithFactory({
      create: <TEntity>(id: string, keyOf: RepositoryKeyOf<TEntity>) => new SqliteJsonRepository<TEntity>(id, keyOf, () => this.requireDatabase(), this.writeQueue, () => this.#transactionDepth > 0),
      createAgentRuns: (id, keyOf) => new SqliteAgentRunStateRepository(id, keyOf, () => this.requireDatabase(), this.writeQueue, () => this.#transactionDepth > 0),
      createRunTraceEvents: (id, keyOf) => new SqliteRunTraceEventRepository(id, keyOf, () => this.requireDatabase(), this.writeQueue, () => this.#transactionDepth > 0)
    });
  }

  async connect(): Promise<void> {
    if (this.#database !== undefined) {
      return;
    }
    const databaseFile = resolveSqliteFile(this.config.file);
    ensureSqliteParentDirectory(databaseFile);
    const database = new DatabaseSync(databaseFile);
    database.exec("PRAGMA foreign_keys = ON");
    database.exec(`PRAGMA busy_timeout = ${this.config.busyTimeoutMs}`);
    database.exec("PRAGMA temp_store = MEMORY");
    if (this.config.wal === true && this.config.file !== ":memory:") {
      database.exec("PRAGMA journal_mode = WAL");
      database.exec("PRAGMA synchronous = NORMAL");
    }
    this.#database = database;
  }

  async close(): Promise<void> {
    this.#database?.close();
    this.#database = undefined;
  }

  async health(): Promise<StorageHealth> {
    if (this.#database === undefined) {
      return { driver: "sqlite", profile: this.profile, status: "unavailable", details: { connected: false } };
    }
    const row = this.#database.prepare("SELECT 1 AS ok").get();
    return { driver: "sqlite", profile: this.profile, status: readColumnNumber(row, "ok") === 1 ? "healthy" : "degraded", migrationVersion: this.readCurrentMigrationVersion(), details: { connected: true, singleWriter: true, pendingWrites: this.writeQueue.pending } };
  }

  async migrate(input: StorageMigrationInput = {}): Promise<StorageMigrationResult> {
    const database = this.requireDatabase();
    database.exec(sqliteMigrationHistorySql);
    database.exec(sqliteRepositoryRecordsSql);
    database.exec(sqliteTraceSequenceLookupIndexSql);
    database.exec(sqliteTraceTypeTimestampLookupIndexSql);
    const migrationId = input.targetVersion ?? waggleInitialMigration.id;
    const existing = database.prepare("SELECT id FROM schema_migration_history WHERE id = ?").get(migrationId);
    if (input.dryRun === true) {
      return { driver: "sqlite", profile: this.profile, toVersion: migrationId, appliedMigrationIds: [], status: "dry_run" };
    }
    if (existing !== undefined) {
      return { driver: "sqlite", profile: this.profile, fromVersion: migrationId, toVersion: migrationId, appliedMigrationIds: [], status: "already_current" };
    }
    database.prepare("INSERT INTO schema_migration_history (id, applied_at, driver) VALUES (?, ?, ?)").run(migrationId, new Date().toISOString(), "sqlite");
    return { driver: "sqlite", profile: this.profile, toVersion: migrationId, appliedMigrationIds: [migrationId], status: "applied" };
  }

  async transaction<T>(fn: (tx: StorageTransaction) => Promise<T>, options: TransactionOptions = {}): Promise<T> {
    return this.writeQueue.enqueue("sqlite.transaction", async () => {
      const database = this.requireDatabase();
      const readOnly = options.readOnly === true;
      database.exec(readOnly ? "BEGIN" : "BEGIN IMMEDIATE");
      this.#transactionDepth += 1;
      try {
        const result = await fn({ id: `tx_${randomUUID()}`, driver: "sqlite", profile: this.profile, readOnly });
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      } finally {
        this.#transactionDepth -= 1;
      }
    });
  }

  private requireDatabase(): DatabaseSync {
    if (this.#database === undefined) {
      throw new Error("SQLite storage adapter is not connected");
    }
    return this.#database;
  }

  private readCurrentMigrationVersion(): string {
    const migrationTable = this.requireDatabase().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get("schema_migration_history");
    if (migrationTable === undefined) {
      return "not_migrated";
    }
    const migration = this.requireDatabase().prepare("SELECT id FROM schema_migration_history ORDER BY applied_at DESC LIMIT 1").get();
    return readColumnText(migration, "id") ?? "not_migrated";
  }
}

function resolveSqliteFile(file: string): string {
  return file === "~" || file.startsWith("~/") || file.startsWith("~\\") ? join(homedir(), file.slice(2)) : file;
}

function ensureSqliteParentDirectory(file: string): void {
  if (file === ":memory:") {
    return;
  }
  mkdirSync(dirname(file), { recursive: true });
}

function traceEventId(runId: string, sequence: number): string {
  return `trace_${runId}_${sequence.toString().padStart(4, "0")}`;
}

function isTerminalRunStatus(status: AgentRunRecord["status"]): boolean {
  return status === "succeeded" || status === "failed" || status === "cancelled" || status === "expired";
}

export interface CreateSqliteStorageAdapterOptions {
  readonly profile?: WaggleProfile;
}

export function createSqliteStorageAdapter(config: SqliteStorageConfig, options: CreateSqliteStorageAdapterOptions = {}): SqliteStorageAdapter {
  return new SqliteStorageAdapter(config, options);
}

export const sqliteStorageDriverPlan = {
  driver: "node:sqlite",
  nodeRuntime: "node>=24",
  singleWriterQueue: "LocalWriteQueue",
  storesRepositoryPayloadsAs: "json_text"
} as const;
