# Waggle Package User and Operations Guide

This guide is for operators using `waggle-<version>-<channel>.tgz`. Source build, CI/CD, architecture, and internal engineering documents are not included in the package. Use the source repository for full engineering documentation.

For Waggle Desktop, Honeydo, and other products that connect to Waggle through `@crewbeelab/waggle-sdk`, see [SDK External Product Integration Guide](./sdk-integration.md).

## Included modules

| Module | Package path | Runtime | Purpose |
| --- | --- | --- | --- |
| Control Plane | `apps/control-plane/dist/` | Local Node process or Docker container | Waggle HTTP API, health, Doctor, Project/Session/Run/Evidence APIs, Tool Proxy governance. |
| Protocol / Core / Runtime | `packages/*/dist/` | Loaded by Control Plane | Protocol contracts, storage, permissions, RunPermissionBoundary, Tool Proxy, runtime adapter. |
| PostgreSQL | `postgres` service in `docker-compose.yml` | Docker Compose | Persistent database for Advanced Local and Server Single Node. |
| Scripts | `scripts/*.mjs` | Node.js | Install dependencies, start local process, deploy Compose, restart services, run smoke checks. |
| Configuration | `.env.example`, `config/` | Files | Environment variables, tool registry, ProductIntegration, worker/sandbox sample configuration. |

The P0 package does not expose an end-user GUI. Access is through HTTP APIs.

## Resources and ports

| Track | Required resources | Default ports | Data |
| --- | --- | --- | --- |
| Desktop Local | Node.js `>=24`, Corepack/pnpm | Control Plane `8080` | SQLite file under `.waggle/state/...` |
| Advanced Local | Windows/private machine, Docker Desktop or Docker Engine with Compose | Control Plane `8080`, PostgreSQL `5432` | Compose project `crewbeelab-waggle`, named volume `waggle-postgres-data` |
| Server Single Node | Linux VM/server, Docker Engine with Compose | Control Plane `8080`, PostgreSQL `5432` | Compose project `crewbeelab-waggle`, named volume `waggle-postgres-data`; production backup required |

Port variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `WAGGLE_HTTP_PORT` | `8080` | Control Plane HTTP port. |
| `WAGGLE_POSTGRES_PORT` | `5432` | PostgreSQL host port. |

## Compose project and data persistence

The package pins the Docker Compose project name to `crewbeelab-waggle`. Helper scripts pass this project name to Docker Compose, and `docker-compose.yml` declares the same name for direct `docker compose -f docker-compose.yml ...` usage. PostgreSQL data is stored in the project-scoped named volume `waggle-postgres-data`, so it is no longer selected from the package directory name.

Upgrade-safe operations:

- `node scripts/deploy.mjs ... --target compose ... --apply`
- `node scripts/restart.mjs --target compose`
- `docker compose -f docker-compose.yml up -d --build`
- `docker compose -f docker-compose.yml down`

These commands rebuild or recreate containers while keeping the PostgreSQL volume. Delete data only with `docker compose -f docker-compose.yml down -v` under the same project. To intentionally reuse a legacy pre-fixed project, pass `--project-name <old-project>` to `deploy.mjs` / `restart.mjs`, or set `WAGGLE_COMPOSE_PROJECT_NAME=<old-project>` before running the helper script. For direct Compose commands, use `docker compose --project-name <old-project> -f docker-compose.yml ...` or set `COMPOSE_PROJECT_NAME=<old-project>`.

## Configuration

Create `.env` from the template:

```bash
cp .env.example .env
```

Common variables:

| Variable | Purpose | Typical value |
| --- | --- | --- |
| `WAGGLE_DEPLOYMENT_ENV` | Runtime environment | `development` or `release` |
| `WAGGLE_PROFILE` | Deployment profile | `desktop-local`, `developer-lite`, `server` |
| `WAGGLE_STORAGE_DRIVER` | Storage driver | `sqlite` or `postgres` |
| `WAGGLE_SQLITE_FILE` | SQLite file path | `.waggle/state/desktop/waggle.sqlite` |
| `WAGGLE_DATABASE_URL` | PostgreSQL URL | `postgresql://waggle:waggle@postgres:5432/waggle` inside Compose |
| `WAGGLE_COMPOSE_PROJECT_NAME` | Optional Compose project override | Default `crewbeelab-waggle`; use old project name only for legacy data reuse |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | PostgreSQL initialization | Deployment-specific |
| `WAGGLE_MODEL_PROVIDER_ID` / `WAGGLE_MODEL_ID` / `WAGGLE_MODEL_BASE_URL` | LLM provider/model | Provider-specific |
| `WAGGLE_MODEL_CREDENTIAL_ENV` | Environment variable containing the real model key | Example: `ZAI_API_KEY` |

Do not store real keys in the repository or documentation. Use environment variables, deployment secrets, or the organization secret manager.

## Install

Unpack and enter the package directory:

```bash
tar -xzf waggle-0.7.0-release.tgz
cd waggle-0.7.0-release
```

Install runtime dependencies:

```bash
node scripts/install.mjs --production
```

## Desktop Local: SQLite local process

Start:

```bash
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8080
```

Stop: press `Ctrl+C` in the foreground terminal.

Restart:

```bash
node scripts/restart.mjs --target local --environment release --profile desktop-local --database sqlite --host 127.0.0.1 --port 8080
```

`restart.mjs --target local` does not terminate another foreground process automatically.

## Advanced Local / Server Single Node: Docker Compose + PostgreSQL

Smoke check:

```bash
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
```

Deployment plan:

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
```

Apply deployment:

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --project-name crewbeelab-waggle --apply
```

Direct Compose equivalent:

```bash
docker compose -f docker-compose.yml up -d --build
```

## Status, stop, and restart

Status:

```bash
docker compose -f docker-compose.yml ps
```

Logs:

```bash
docker compose -f docker-compose.yml logs control-plane
docker compose -f docker-compose.yml logs postgres
```

Restart with rebuild:

```bash
node scripts/restart.mjs --target compose
```

Restart without rebuild:

```bash
node scripts/restart.mjs --target compose --no-build
```

Stop and keep data:

```bash
docker compose -f docker-compose.yml down
```

Stop and delete PostgreSQL data:

```bash
docker compose -f docker-compose.yml down -v
```

Use `down -v` only when database cleanup is intentional.

## Health checks

```bash
curl http://127.0.0.1:8080/waggle/v1/health
curl http://127.0.0.1:8080/waggle/v1/doctor
curl http://127.0.0.1:8080/waggle/v1/system/storage
```

| Endpoint | Purpose |
| --- | --- |
| `/waggle/v1/health` | Liveness and storage health. |
| `/waggle/v1/doctor` | Compatibility, runtime, storage, and configuration diagnostics. |
| `/waggle/v1/system/storage` | Active storage profile, driver, capabilities, migration, and secret-hiding status. |

## Backup, upgrade, rollback

For Compose production tracks, including Advanced Local release and Server Single Node:

1. Build and verify the new release package.
2. Back up PostgreSQL with `pg_dump`, a managed backup, or the organization standard process.
3. Run PostgreSQL `deploy-smoke`.
4. Apply Compose deployment.
5. Verify health, doctor, and storage endpoints.
6. If a migration is not backward compatible, roll back by restoring the previous image/package and matching database backup.
