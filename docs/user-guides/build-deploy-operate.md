# Build, Deploy, and Operate Waggle

This is the single user/operator manual for building, packaging, deploying, restarting, and operating Waggle across supported environments.

Waggle currently supports three tracks:

| Track | Use when | Runtime | Database | Main command |
| --- | --- | --- | --- | --- |
| Desktop Local | Local desktop use with no external services | Local Node process | SQLite | `node scripts/start.mjs --database sqlite` |
| Advanced Local | Local/private single-machine deployment, developer verification, or small production where Docker Compose is acceptable | Docker Compose | PostgreSQL | `node scripts/deploy.mjs --target compose --database postgres --apply` |
| Server Single Node | Dedicated Linux server / VM / external product backend integration | Docker Compose | PostgreSQL | `node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply` |

Kubernetes/k3s/Helm is not part of the current default deployment path.

## Requirements

| Track | Required software |
| --- | --- |
| Desktop Local | Node.js `>=24`, Corepack, pnpm `11.1.2` |
| Advanced Local | Docker Desktop or Docker Engine with Compose; Node/Corepack only if building from source or running helper scripts instead of direct `docker compose` |
| Server Single Node | Docker Engine with Compose; Node/Corepack only if building from source or running helper scripts instead of direct `docker compose` |

Initial source setup:

```bash
corepack enable
corepack prepare pnpm@11.1.2 --activate
corepack pnpm setup
```

## Environment and release modes

`WAGGLE_DEPLOYMENT_ENV` describes build/runtime mode. `WAGGLE_PROFILE` describes the deployment scenario. `WAGGLE_STORAGE_DRIVER` selects the database. All three tracks can be used in development or release mode:

| Track | Development mode | Release mode |
| --- | --- | --- |
| Desktop Local | `development + desktop-local + sqlite`; source-run or development package | `release + desktop-local + sqlite`; built package for local desktop use |
| Advanced Local | `development + developer-lite + postgres`; local integration and server-like verification | `release + server + postgres`; formal local/private/small single-machine production when Docker Compose operations are acceptable |
| Server Single Node | `development + server + postgres`; staging/pre-release server verification | `release + server + postgres`; dedicated server/VM production |

The Advanced Local release mode is a valid production shape. The difference from Server Single Node is operational context: it runs on a local/private machine rather than a dedicated Linux server/VM, so availability, backup, access control, and Docker Desktop/Engine lifecycle must be accepted by the product/operator.

## Configuration

Copy `.env.example` to `.env` when using Compose. For local process runs, export the same values in the shell if needed.

Common variables:

| Variable | Purpose | Typical value |
| --- | --- | --- |
| `WAGGLE_DEPLOYMENT_ENV` | Deployment environment | `development` or `release` |
| `WAGGLE_PROFILE` | Runtime profile | `desktop-local`, `developer-lite`, or `server` |
| `WAGGLE_HTTP_HOST` | Local process bind host | `127.0.0.1` for desktop, `0.0.0.0` for containers |
| `WAGGLE_HTTP_PORT` | Control Plane host port | `8080` |
| `WAGGLE_STORAGE_DRIVER` | Storage driver | `sqlite` or `postgres` |
| `WAGGLE_SQLITE_FILE` | SQLite file path | `.waggle/state/desktop/waggle.sqlite` |
| `WAGGLE_DATABASE_URL` | PostgreSQL URL | `postgresql://waggle:waggle@postgres:5432/waggle` inside Compose |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Compose PostgreSQL settings | deployment-specific |
| `WAGGLE_POSTGRES_PORT` | Host PostgreSQL port | `5432` |

LLM provider variables are documented in [model-configuration.md](./model-configuration.md).

## Build and package

Run the release gate before publishing a package:

```bash
corepack pnpm check
```

Package commands write to `dist/packages/`:

```bash
corepack pnpm package:dev
corepack pnpm package:release
```

Expected output:

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

Each package includes compiled app/package outputs, `config/`, `docs/`, `examples/`, `scripts/`, `.env.example`, `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `PACKAGE-QUICKSTART.zh-CN.md`, and `release-manifest.json`.

## Track A: Desktop Local with SQLite

Use this for zero external services on Windows/local desktop. Future macOS local packaging should follow the same SQLite-first shape.

PowerShell:

```powershell
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

Bash:

```bash
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8080
```

Stop with `Ctrl+C`. Restart by running the same `start.mjs` command again, or:

```bash
node scripts/restart.mjs --target local --environment development --profile desktop-local --database sqlite --host 127.0.0.1 --port 8080
```

## Track B: Advanced Local with Docker Compose + PostgreSQL

Use this on a local/private machine when PostgreSQL and Docker Compose are required. It supports both development verification and formal small/local production.

Development mode:

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

Release / production mode:

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

Equivalent direct command:

```bash
docker compose -f docker-compose.yml up -d --build
```

Restart without rebuilding:

```bash
node scripts/restart.mjs --target compose --no-build
```

## Track C: Server Single Node with Docker Compose + PostgreSQL

Use this on a Linux server or cloud VM. It can serve as the server-side Waggle Control Plane for external product backends. Product backends still own business data and final business writes; Waggle owns Agent runtime governance, Tool Proxy, RunPermissionBoundary, trace/audit, and confirmation flow.

Prepare `.env` with release/server/PostgreSQL values and deployment secrets, then run:

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

If deploying from an already-built package, unpack it and run the same `deploy.mjs` commands from the package directory.

For TLS, public hostnames, or centralized access logs, place Nginx, Caddy, or an organization-standard reverse proxy in front of the Control Plane and keep direct container ports private where possible.

## Access and health checks

Control Plane defaults to port `8080`; Compose PostgreSQL defaults to host port `5432`.

PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/system/storage
```

Bash:

```bash
curl http://127.0.0.1:8080/waggle/v1/health
curl http://127.0.0.1:8080/waggle/v1/doctor
curl http://127.0.0.1:8080/waggle/v1/system/storage
```

The storage response should report the expected profile, driver, migration version, health, and `hidesSecrets: true`.

## Operations

Compose status and logs:

```bash
docker compose -f docker-compose.yml ps
docker compose -f docker-compose.yml logs control-plane
docker compose -f docker-compose.yml logs postgres
```

Stop services:

```bash
docker compose -f docker-compose.yml down
```

Delete PostgreSQL data only when intentional:

```bash
docker compose -f docker-compose.yml down -v
```

Backup/upgrade checklist for Compose production tracks, including Advanced Local release and Server Single Node:

1. Build and verify the new release package.
2. Back up PostgreSQL using `pg_dump` or the organization backup process.
3. Run PostgreSQL deploy smoke against staging or the target database.
4. Apply Compose deployment.
5. Verify health, doctor, and storage endpoints.
6. Roll back by restoring the previous image/package and matching database backup when a migration is not backward compatible.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `Missing apps/control-plane/dist/main.js` | Run `corepack pnpm build:ts` or use a built package. |
| SQLite path fails | Use a writable path; quote paths containing spaces. |
| Compose deploy only prints a plan | Pass `--apply`; dry-run is the default safety behavior. |
| Docker Compose cannot start | Confirm Docker is running and `docker compose version` works. |
| PostgreSQL is unhealthy | Check `docker compose logs postgres`, credentials, port conflicts, and volume state. |
| Control Plane cannot connect to PostgreSQL | Inside Compose, `WAGGLE_DATABASE_URL` should point to `postgres:5432`. |
| Host port unavailable | Change `WAGGLE_HTTP_PORT` or `WAGGLE_POSTGRES_PORT`. |
| Health endpoint unreachable | Confirm the process/container is running and the expected port is exposed. |
| Model auth fails | See [model-configuration.md](./model-configuration.md). |
