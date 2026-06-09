import { randomUUID } from "node:crypto";
import pg from "pg";
import type { Pool, PoolClient, QueryResult } from "pg";
import type { StorageHealth, StorageMigrationInput, StorageMigrationResult, WaggleProfile } from "@crewbeelab/waggle-protocol";
import type { PostgresStorageConfig } from "../../config.js";
import { postgresServerStorageCapabilities } from "../../profile.js";
import type { StorageAdapter, StorageTransaction, TransactionOptions } from "../../adapter.js";
import type { WaggleRepository, WaggleRepositories } from "../../repositories.js";
import { createRepositorySetWithFactory, type RepositoryKeyOf } from "../../repository-set.js";
import { waggleInitialMigration } from "../../migration.js";

const { Pool: PgPool } = pg;

type Queryable = Pick<Pool | PoolClient, "query">;

const postgresRepositoryRecordsSql = `
CREATE TABLE IF NOT EXISTS waggle_repository_records (
  repository_id text NOT NULL,
  record_id text NOT NULL,
  payload_json jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (repository_id, record_id)
);
`;

const postgresMigrationHistorySql = `
CREATE TABLE IF NOT EXISTS schema_migration_history (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL,
  driver text NOT NULL
);
`;

const postgresMigrationAdvisoryLockKey = 92006601;

class PostgresJsonRepository<TEntity> implements WaggleRepository<TEntity> {
  constructor(readonly id: string, readonly keyOf: RepositoryKeyOf<TEntity>, private readonly queryable: () => Queryable) {}

  async create(input: TEntity) {
    return this.upsert(input);
  }

  async upsert(input: TEntity) {
    const recordId = this.keyOf(input);
    const existing = await this.queryable().query("SELECT payload_json FROM waggle_repository_records WHERE repository_id = $1 AND record_id = $2", [this.id, recordId]) as QueryResult;
    await this.queryable().query(
      `INSERT INTO waggle_repository_records (repository_id, record_id, payload_json, created_at, updated_at)
       VALUES ($1, $2, $3::jsonb, now(), now())
       ON CONFLICT(repository_id, record_id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
      [this.id, recordId, JSON.stringify(input)]
    );
    return { id: recordId, status: existing.rowCount === 0 ? "created" : "updated" } as const;
  }

  async get(id: string): Promise<TEntity | undefined> {
    const result = await this.queryable().query("SELECT payload_json FROM waggle_repository_records WHERE repository_id = $1 AND record_id = $2", [this.id, id]) as QueryResult<{ payload_json: TEntity }>;
    return result.rows[0]?.payload_json;
  }

  async list(): Promise<readonly TEntity[]> {
    const result = await this.queryable().query("SELECT payload_json FROM waggle_repository_records WHERE repository_id = $1 ORDER BY record_id ASC", [this.id]) as QueryResult<{ payload_json: TEntity }>;
    return result.rows.map((row) => row.payload_json);
  }
}

export interface CreatePostgresStorageAdapterOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly profile?: WaggleProfile;
}

export class PostgresStorageAdapter implements StorageAdapter {
  readonly id = "postgres-storage-adapter";
  readonly driver = "postgres";
  readonly profile: WaggleProfile;
  readonly capabilities = postgresServerStorageCapabilities;
  readonly repositories: WaggleRepositories;
  #pool: Pool | undefined;

  constructor(readonly config: PostgresStorageConfig, readonly options: CreatePostgresStorageAdapterOptions = {}) {
    this.profile = options.profile ?? "server";
    this.repositories = createRepositorySetWithFactory({
      create: <TEntity>(id: string, keyOf: RepositoryKeyOf<TEntity>) => new PostgresJsonRepository<TEntity>(id, keyOf, () => this.requirePool())
    });
  }

  async connect(): Promise<void> {
    if (this.#pool !== undefined) {
      return;
    }
    const connectionString = this.options.env?.[this.config.urlEnv] ?? process.env[this.config.urlEnv];
    if (typeof connectionString !== "string" || connectionString.length === 0) {
      throw new Error(`PostgreSQL storage requires ${this.config.urlEnv}`);
    }
    this.#pool = new PgPool({
      connectionString,
      min: this.config.pool.min,
      max: this.config.pool.max,
      statement_timeout: this.config.statementTimeoutMs,
      idle_in_transaction_session_timeout: this.config.idleInTransactionSessionTimeoutMs
    });
    await this.#pool.query("SELECT 1");
  }

  async close(): Promise<void> {
    await this.#pool?.end();
    this.#pool = undefined;
  }

  async health(): Promise<StorageHealth> {
    if (this.#pool === undefined) {
      return { driver: "postgres", profile: this.profile, status: "unavailable", details: { connected: false } };
    }
    await this.#pool.query("SELECT 1 AS ok");
    const migrationVersion = await this.readCurrentMigrationVersion();
    return { driver: "postgres", profile: this.profile, status: "healthy", migrationVersion, details: { connected: true, poolMax: this.config.pool.max } };
  }

  async migrate(input: StorageMigrationInput = {}): Promise<StorageMigrationResult> {
    const client = await this.requirePool().connect();
    const migrationId = input.targetVersion ?? waggleInitialMigration.id;
    let transactionStarted = false;
    try {
      await client.query("SELECT pg_advisory_lock($1)", [postgresMigrationAdvisoryLockKey]);
      await client.query(postgresMigrationHistorySql);
      const existing = await client.query("SELECT id FROM schema_migration_history WHERE id = $1", [migrationId]);
      if (input.dryRun === true) {
        return { driver: "postgres", profile: this.profile, toVersion: migrationId, appliedMigrationIds: [], status: "dry_run" };
      }
      if (existing.rowCount !== 0) {
        return { driver: "postgres", profile: this.profile, fromVersion: migrationId, toVersion: migrationId, appliedMigrationIds: [], status: "already_current" };
      }

      await client.query("BEGIN");
      transactionStarted = true;
      await client.query(waggleInitialMigration.sql);
      await client.query(postgresRepositoryRecordsSql);
      await client.query("INSERT INTO schema_migration_history (id, applied_at, driver) VALUES ($1, now(), $2)", [migrationId, "postgres"]);
      await client.query("COMMIT");
      transactionStarted = false;
      return { driver: "postgres", profile: this.profile, toVersion: migrationId, appliedMigrationIds: [migrationId], status: "applied" };
    } catch (error) {
      if (transactionStarted) {
        await client.query("ROLLBACK");
      }
      throw error;
    } finally {
      try {
        await client.query("SELECT pg_advisory_unlock($1)", [postgresMigrationAdvisoryLockKey]);
      } finally {
        client.release();
      }
    }
  }

  async transaction<T>(fn: (tx: StorageTransaction) => Promise<T>, options: TransactionOptions = {}): Promise<T> {
    const client = await this.requirePool().connect();
    try {
      if (options.isolation === "serializable") {
        await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
      } else {
        await client.query("BEGIN");
      }
      const result = await fn({ id: `tx_${randomUUID()}`, driver: "postgres", profile: this.profile, readOnly: options.readOnly === true });
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private requirePool(): Pool {
    if (this.#pool === undefined) {
      throw new Error("PostgreSQL storage adapter is not connected");
    }
    return this.#pool;
  }

  private async readCurrentMigrationVersion(): Promise<string> {
    const migrationTable = await this.requirePool().query("SELECT to_regclass('schema_migration_history') AS table_name") as QueryResult<{ table_name: string | null }>;
    if (migrationTable.rows[0]?.table_name === null) {
      return "not_migrated";
    }
    const migration = await this.requirePool().query("SELECT id FROM schema_migration_history ORDER BY applied_at DESC LIMIT 1") as QueryResult<{ id: string }>;
    return migration.rows[0]?.id ?? "not_migrated";
  }
}

export function createPostgresStorageAdapter(config: PostgresStorageConfig, options: CreatePostgresStorageAdapterOptions = {}): PostgresStorageAdapter {
  return new PostgresStorageAdapter(config, options);
}

export const postgresStorageDriverPlan = {
  driver: "pg",
  connectionSource: "WAGGLE_DATABASE_URL",
  initialMigrationId: waggleInitialMigration.id,
  migrationLock: "pg_advisory_lock",
  migrationSource: "waggleMvpPostgresInitialMigrationSql",
  storesRepositoryPayloadsAs: "jsonb",
  distributedCoordination: ["idempotency_keys", "run_queue", "worker_leases", "worker_heartbeats", "outbox_events", "callback_deliveries", "retention_records"]
} as const;
