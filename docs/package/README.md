# Waggle Package User and Operations Guide

This guide is for operators using `waggle-<version>-<channel>.tgz`. Source build, CI/CD, architecture, and internal engineering documents are not included in the package. Use the source repository for full engineering documentation.

> A package is a snapshot of source at package-build time. When starting Waggle from the framework Windows source workspace, first run `corepack pnpm package:dev` in the source root, then deploy `development + developer-lite + postgres` from the newly generated package. Running Compose `--build` inside an older package only rebuilds that older snapshot; it does not import current repository source.

For Waggle Desktop, Honeydo, and other products that connect to Waggle through `@crewbeelab/waggle-sdk`, see [Waggle Integration Manual](./waggle-integration-manual.md).

## External services and ports

| Service | Default port | External purpose |
| --- | ---: | --- |
| Waggle Control Plane HTTP API | `8787` | Health, Doctor, Project, Run, Event, Confirmation, Evidence, Provider registration, and Tool Proxy governance APIs. |
| Waggle Control Plane SSE | `8787` | RunEvent stream consumed by Waggle Desktop or external products through the SDK. |
| PostgreSQL | `5432` | Waggle runtime/governance metadata storage for Compose deployments. |

The P0 package does not expose an end-user GUI. Waggle Desktop or an external product UI connects to the Control Plane HTTP/SSE service through `@crewbeelab/waggle-sdk`.

## Resources and ports

| Track | Required resources | Default ports | Data |
| --- | --- | --- | --- |
| Desktop Local | Node.js `>=24`, Corepack/pnpm | Control Plane `8787` | SQLite file under `.waggle/state/...` |
| Advanced Local | Windows/private machine, Docker Desktop or Docker Engine with Compose | Control Plane `8787`, PostgreSQL `5432` | Compose project `crewbeelab-waggle`, named volume `waggle-postgres-data` |
| Server Single Node | Linux VM/server, Docker Engine with Compose | Control Plane `8787`, PostgreSQL `5432` | Compose project `crewbeelab-waggle`, named volume `waggle-postgres-data`; production backup required |

Port variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `WAGGLE_HTTP_PORT` | `8787` | Control Plane HTTP port. |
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

### CLI / Desktop model configuration files

For Waggle Desktop and CLI Direct Mode, model selection can also be configured through OpenCode-like config files. The package includes the full model guide at `docs/model-configuration.md`.

Config locations are merged in this order; later files override earlier files:

| Layer | Path | Intended use | Secret rule |
| --- | --- | --- | --- |
| User global | `~/.config/waggle/config.json` | User-wide default provider/model/baseURL and env or local-auth references. | No raw API keys. |
| Project shared | `<project>/waggle.json` | Team/project-shared model defaults. Safe to commit when it contains only provider/model/baseURL/env refs. | No raw API keys. |
| Project config | `<project>/.waggle/config.json` | Project-local Waggle settings. Usually local runtime state/config. | No raw API keys. |
| Project local override | `<project>/.waggle/local.json` | Machine-local overrides for one checkout. Do not commit. | No raw API keys. |
| Local auth fallback | `~/.local/share/waggle/auth.json` | Internal CLI/Desktop credential store written by `waggle connect --api-key*`. | Contains local secrets; do not edit by hand and do not commit. |

Use `waggle connect <provider> --env <API_KEY_ENV>` to store an environment reference, or `waggle connect <provider> --api-key-file <path>` / `--api-key-stdin` to store the raw key only in the local auth fallback and write `{waggle_auth:<provider>}` into config. During `waggle run`, local auth is sent as `modelRequest.inline_api_key` with `persist=false`; the Control Plane converts it to a run-scoped secret reference and redacts public run/evidence output.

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
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8787
```

Stop: press `Ctrl+C` in the foreground terminal.

Restart:

```bash
node scripts/restart.mjs --target local --environment release --profile desktop-local --database sqlite --host 127.0.0.1 --port 8787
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
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/system/storage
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
