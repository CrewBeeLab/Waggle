import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import type { StorageHealth, StorageMigrationInput, StorageMigrationResult, WaggleProfile } from "@crewbeelab/waggle-protocol";
import type { SqliteStorageConfig } from "../../config.js";
import { sqliteLocalStorageCapabilities } from "../../profile.js";
import type { WaggleRepository, WaggleRepositories } from "../../repositories.js";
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
  constructor(readonly id: string, readonly keyOf: RepositoryKeyOf<TEntity>, private readonly database: () => DatabaseSync, private readonly writeQueue: LocalWriteQueue, private readonly inTransaction: () => boolean) {}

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
      create: <TEntity>(id: string, keyOf: RepositoryKeyOf<TEntity>) => new SqliteJsonRepository<TEntity>(id, keyOf, () => this.requireDatabase(), this.writeQueue, () => this.#transactionDepth > 0)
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
