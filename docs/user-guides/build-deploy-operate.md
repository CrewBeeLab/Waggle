# Build, Deploy, and Operate Waggle

This is the single user/operator manual for building, packaging, deploying, restarting, and operating Waggle across supported environments.

## Workspace Windows default startup

In the `E:\1-CrewBeeLab\Waggle` Windows development workspace, an unqualified request to “start local Waggle” always selects **Advanced Local development with Docker Desktop + Docker Compose + PostgreSQL**. Desktop Local/SQLite remains supported only when the caller explicitly requests that track.

The default startup is a latest-source operation. Run all phases in order:

```powershell
cd E:\1-CrewBeeLab\Waggle\waggle
corepack pnpm package:dev

# Start Docker Desktop when needed and wait for this command to succeed.
docker info

cd E:\1-CrewBeeLab\Waggle\waggle\dist\packages\waggle-0.7.0-development
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply

docker compose -f docker-compose.yml ps
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/compatibility
```

`package:dev` is what transfers current repository source into the runnable package. The Compose deploy then transfers that package into a rebuilt image and recreated containers. A healthy old container proves only that an older artifact can run. Likewise, `docker compose ... --build` inside an old package rebuilds that old package; it does not pick up newer repository source.

Use `docker compose up -d`, automatic Docker Desktop recovery, or `restart.mjs --target compose --no-build` only when the caller explicitly requests no-build recovery. Do not silently fall back to Desktop Local/SQLite when Docker is unavailable.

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
corepack pnpm install --frozen-lockfile
```

Command reference:

| Command | Purpose |
| --- | --- |
| `corepack enable` | Enables Corepack so Node.js can use the package manager declared by the repository. |
| `corepack prepare pnpm@11.1.2 --activate` | Downloads and activates the pnpm version required by this repository. |
| `corepack pnpm install --frozen-lockfile` | Installs dependencies from `pnpm-lock.yaml`; fails if the lockfile does not match, preventing implicit dependency changes. |

## Environment and release modes

`WAGGLE_DEPLOYMENT_ENV` describes build/runtime mode. `WAGGLE_PROFILE` describes the deployment scenario. `WAGGLE_STORAGE_DRIVER` selects the database. All three tracks can be used in development or release mode:

| Track | Development mode | Release mode |
| --- | --- | --- |
| Desktop Local | `development + desktop-local + sqlite`; source-run or development package | `release + desktop-local + sqlite`; built package for local desktop use |
| Advanced Local | `development + developer-lite + postgres`; local integration and server-like verification | `release + server + postgres`; formal local/private/small single-machine production when Docker Compose operations are acceptable |
| Server Single Node | `development + server + postgres`; staging/pre-release server verification | `release + server + postgres`; dedicated server/VM production |

The Advanced Local release mode is a valid production shape. The difference from Server Single Node is operational context: it runs on a local/private machine rather than a dedicated Linux server/VM, so availability, backup, access control, and Docker Desktop/Engine lifecycle must be accepted by the product/operator.

## Command source and working directory

Commands in this manual belong to two different phases:

| Phase | Working directory | Purpose | Typical command |
| --- | --- | --- | --- |
| Build a package from source | Waggle source repository root | Install dependencies, compile TypeScript, run checks, and create `dist/packages/*.tgz` | `corepack pnpm package:release` |
| Install/deploy from a built package | Unpacked `waggle-<version>-<channel>/` directory | Install runtime dependencies, start the local process, start Docker Compose services, inspect logs and health | `node scripts/deploy.mjs ... --apply` |

If you received a versioned `waggle-<version>-<channel>.tgz` as the intended immutable artifact, you do not run `corepack pnpm package:*` again. Unpack that exact package and run `install/start/deploy/restart` scripts from the unpacked directory. This artifact-install rule does not override the framework workspace development default: starting from a source checkout must build a new development package first.

## Compose project name and PostgreSQL persistence

Waggle uses the fixed Docker Compose project name `crewbeelab-waggle`. The source `docker-compose.yml` declares this project name, and helper scripts pass it to Docker Compose by default. Different checkout directories or different unpacked package directories no longer create different project-scoped PostgreSQL volumes.

Default persistent data for Advanced Local and Server Single Node is the Compose named volume `waggle-postgres-data` under project `crewbeelab-waggle`. These operations keep the database intact:

- `node scripts/deploy.mjs ... --target compose ... --apply`
- `node scripts/restart.mjs --target compose`
- `docker compose -f docker-compose.yml up -d --build`
- `docker compose -f docker-compose.yml down`

Use `docker compose -f docker-compose.yml down -v` only for intentional database cleanup and reinitialization. To reuse a legacy deployment created before the fixed project name, run helper scripts with `--project-name <old-project>` or set `WAGGLE_COMPOSE_PROJECT_NAME=<old-project>`. For direct Compose commands, use `docker compose --project-name <old-project> -f docker-compose.yml ...` or set `COMPOSE_PROJECT_NAME=<old-project>`.

## Configuration

Copy `.env.example` to `.env` when using Compose. For local process runs, export the same values in the shell if needed.

Common variables:

| Variable | Purpose | Typical value |
| --- | --- | --- |
| `WAGGLE_DEPLOYMENT_ENV` | Deployment environment | `development` or `release` |
| `WAGGLE_PROFILE` | Runtime profile | `desktop-local`, `developer-lite`, or `server` |
| `WAGGLE_HTTP_HOST` | Local process bind host | `127.0.0.1` for desktop, `0.0.0.0` for containers |
| `WAGGLE_HTTP_PORT` | Control Plane host port | `8787` |
| `WAGGLE_STORAGE_DRIVER` | Storage driver | `sqlite` or `postgres` |
| `WAGGLE_SQLITE_FILE` | SQLite file path | `.waggle/state/desktop/waggle.sqlite` |
| `WAGGLE_WORKSPACE_PARENT` | Managed workspace parent for Docker/server Projects | `/waggle/workspaces` in Compose; `/var/lib/waggle/workspaces` for server single-node |
| `WAGGLE_DATABASE_URL` | PostgreSQL URL | `postgresql://waggle:waggle@postgres:5432/waggle` inside Compose |
| `WAGGLE_COMPOSE_PROJECT_NAME` | Optional Compose project override | Default `crewbeelab-waggle`; use old project name only for legacy data reuse |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Compose PostgreSQL settings | deployment-specific |
| `WAGGLE_POSTGRES_PORT` | Host PostgreSQL port | `5432` |

LLM provider variables are documented in [model-configuration.md](./model-configuration.md).

## Build and package

This section is only for building packages from source. If you are already inside an unpacked package, skip to the deployment track.

Run the release gate before publishing a package:

```bash
corepack pnpm check
```

Purpose: run diagnostics, tests, typecheck, and build to verify source, contracts, types, and build artifacts before release.

Package commands write to `dist/packages/`:

```bash
corepack pnpm package:dev
corepack pnpm package:release
```

Command reference:

| Command | Purpose | Use when |
| --- | --- | --- |
| `corepack pnpm check` | Runs the full pre-release gate: diagnostics, tests, typecheck, and build. | Before release packaging or production rollout. |
| `corepack pnpm package:dev` | Runs build, then creates a development package. | Development verification and Advanced Local development. |
| `corepack pnpm package:release` | Runs full `check`, then creates a release package. | Formal package and production deployment. |

Expected output:

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

Each package includes compiled app/package outputs, `config/`, package user/operations docs under `docs/`, `examples/`, `scripts/`, `.env.example`, `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `PACKAGE-QUICKSTART.zh-CN.md`, and `release-manifest.json`. The package does not include the full source repository `docs/` tree.

## Use a built package

If you received a `.tgz` package, unpack it and enter the package directory first:

```bash
tar -xzf waggle-0.7.0-release.tgz
cd waggle-0.7.0-release
node scripts/install.mjs --production
```

Command reference:

| Command | Purpose |
| --- | --- |
| `tar -xzf ...` | Unpacks the installable package directory. |
| `cd waggle-...` | Enters the package directory; run later scripts from here. |
| `node scripts/install.mjs --production` | Installs runtime dependencies from the lockfile without rebuilding source by default. |

When starting Desktop Local or Compose from an unpacked package, do not run `corepack pnpm package:*` again.

## Track A: Desktop Local with SQLite

Use this for zero external services on Windows/local desktop. Future macOS local packaging should follow the same SQLite-first shape.

PowerShell:

```powershell
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8787
```

Use case: development from a source checkout.

| Command | Purpose |
| --- | --- |
| `corepack pnpm build:ts` | Compiles TypeScript into `apps/*/dist` and `packages/*/dist`, so `start.mjs` can find `apps/control-plane/dist/main.js`. |
| `node scripts/deploy-smoke.mjs ... --database sqlite` | Creates Control Plane services, connects/migrates SQLite, checks health, then exits; use it as a pre-start validation. |
| `node scripts/start.mjs ... --database sqlite ...` | Starts the Control Plane as a foreground process; SQLite is stored at `--sqlite-file`, and the API listens on `--host/--port`. |

Bash:

```bash
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8787
```

Stop with `Ctrl+C`. Restart by running the same `start.mjs` command again, or:

```bash
node scripts/restart.mjs --target local --environment development --profile desktop-local --database sqlite --host 127.0.0.1 --port 8787
```

Note: `restart.mjs --target local` does not terminate another foreground process automatically. Stop the old process with `Ctrl+C`, then start it again.

Desktop Local from a built release package:

```bash
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8787
```

## Track B: Advanced Local with Docker Compose + PostgreSQL

Use this on a local/private machine when PostgreSQL and Docker Compose are required. It supports both development verification and formal small/local production.

### Windows host with an existing development installation

The standard Windows development installation uses Docker Desktop, Compose project `crewbeelab-waggle`, PostgreSQL, and Control Plane. When Docker Desktop is stopped, port `8787` has no listener and Docker commands cannot inspect the containers, but the containers, image, and named volumes can still be installed. After Docker Desktop starts, `restart: unless-stopped` may restore the previously built containers automatically.

Use this PowerShell sequence when the goal is to start the complete service from the latest local source:

```powershell
cd E:\1-CrewBeeLab\Waggle\waggle
corepack pnpm package:dev

# Start Docker Desktop, then wait until this succeeds.
docker info

cd E:\1-CrewBeeLab\Waggle\waggle\dist\packages\waggle-0.7.0-development
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply

docker compose -f docker-compose.yml ps
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/compatibility
```

The three phases have distinct purposes: `package:dev` proves the installable artifact contains current source; starting Docker Desktop makes the installed Compose runtime available; `deploy.mjs --apply` rebuilds the image and starts or updates the complete PostgreSQL plus Control Plane service. If the image build fails after `package:dev`, the old container may remain healthy, but the latest-code startup is not complete.

To inspect an existing installation after Docker starts:

```powershell
docker compose ls --all
docker ps -a --filter "label=com.docker.compose.project=crewbeelab-waggle"
```

Use `docker compose up -d` or `restart.mjs --target compose --no-build` only for an explicit no-build recovery. Automatic container recovery after Docker Desktop starts also uses the old image and does not establish that the running service contains current source.

Development mode:

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

Command reference:

| Command | Purpose |
| --- | --- |
| `corepack pnpm package:dev` | Builds a development package from source and ensures compiled outputs plus deployment files are present for Docker build context. |
| `node scripts/deploy-smoke.mjs ... --database postgres` | Validates the PostgreSQL driver path by starting services, running migrations, and checking health. Set `WAGGLE_DATABASE_URL` when targeting a local external PostgreSQL instance. |
| `node scripts/deploy.mjs ... --dry-run` | Prints the Compose command that would run; does not start containers. Use it to confirm environment/profile/database parameters. |
| `node scripts/deploy.mjs ... --apply` | Runs Docker Compose with project `crewbeelab-waggle`, building the image and starting PostgreSQL plus Control Plane. |

Release / production mode:

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

Compared with development mode, release / production mode uses `package:release`, runs full `check`, and uses `release + server + postgres` for local/private/small production.

Equivalent direct command:

```bash
docker compose -f docker-compose.yml up -d --build
```

Direct `docker compose` bypasses `deploy.mjs` argument checks. The Compose file still pins project `crewbeelab-waggle`; use it after `.env` and the Compose file have been reviewed.

Restart without rebuilding:

```bash
node scripts/restart.mjs --target compose --no-build
```

`restart.mjs --target compose --no-build` runs Docker Compose with project `crewbeelab-waggle` without rebuilding the image; it ensures services are running with the current Compose config. Compose stores PostgreSQL data in `waggle-postgres-data` and managed project workspaces in `waggle-workspaces` mounted at `/waggle/workspaces`.

## Track C: Server Single Node with Docker Compose + PostgreSQL

Use this on a Linux server or cloud VM. It can serve as the server-side Waggle Control Plane for external product backends. Product backends still own business data and final business writes; Waggle owns Agent runtime governance, Tool Proxy, RunPermissionBoundary, trace/audit, and confirmation flow.

Prepare `.env` with release/server/PostgreSQL values and deployment secrets, then run:

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

Command reference:

| Command | Purpose |
| --- | --- |
| `corepack pnpm package:release` | Builds a formal release package from source and runs full `check`. Skip when a release package is already available. |
| `node scripts/deploy-smoke.mjs --environment release --profile server --database postgres` | Verifies release/server/PostgreSQL config can initialize services, run migrations, and pass health checks. |
| `node scripts/deploy.mjs ... --dry-run` | Prints the production deployment plan without changing services. |
| `node scripts/deploy.mjs ... --apply` | Applies the Compose deployment, building the image and starting/updating services. |

If deploying from an already-built package, unpack it and run the same `deploy.mjs` commands from the package directory.

For TLS, public hostnames, or centralized access logs, place Nginx, Caddy, or an organization-standard reverse proxy in front of the Control Plane and keep direct container ports private where possible.

## Access and health checks

Control Plane defaults to port `8787`; Compose PostgreSQL defaults to host port `5432`.

PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/system/storage
```

Bash:

```bash
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/system/storage
```

The storage response should report the expected profile, driver, migration version, health, and `hidesSecrets: true`.

Command reference:

| Command | Purpose |
| --- | --- |
| `Invoke-RestMethod .../health` / `curl .../health` | Checks whether the Control Plane is alive and reports storage health. |
| `Invoke-RestMethod .../doctor` / `curl .../doctor` | Shows compatibility, runtime, storage, and configuration diagnostics. |
| `Invoke-RestMethod .../system/storage` / `curl .../system/storage` | Shows the active storage profile, driver, capabilities, migration state, and secret-hiding status. |

## Operations

Compose status and logs:

```bash
docker compose -f docker-compose.yml ps
docker compose -f docker-compose.yml logs control-plane
docker compose -f docker-compose.yml logs postgres
```

Command reference:

| Command | Purpose |
| --- | --- |
| `docker compose -f docker-compose.yml ps` | Shows service status, port mappings, and health state. |
| `docker compose -f docker-compose.yml logs control-plane` | Shows Control Plane startup, configuration, and runtime logs. |
| `docker compose -f docker-compose.yml logs postgres` | Shows PostgreSQL initialization, health, and connection-related logs. |

Stop services:

```bash
docker compose -f docker-compose.yml down
```

Result: stops and removes Compose containers and networks while keeping PostgreSQL named volume data.

Delete PostgreSQL data only when intentional:

```bash
docker compose -f docker-compose.yml down -v
```

Result: deletes Compose volumes and local PostgreSQL data for project `crewbeelab-waggle`. Use only when database cleanup is intentional.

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
