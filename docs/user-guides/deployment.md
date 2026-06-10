# Waggle Deployment Overview

This guide is the top-level deployment entry for operators and developers. Waggle uses one Control Plane build and selects runtime shape through explicit environment and storage configuration.

## Deployment tracks

| Track | Intended user | Default environment | Default profile | Default database | Primary command |
| --- | --- | --- | --- | --- | --- |
| Development | Waggle developer / integration engineer | `development` | `developer-lite` | `sqlite` | `corepack pnpm package:dev` |
| Release | production / staging operator | `release` | `server` | `postgres` for Kubernetes plans | `corepack pnpm package:release` |
| Desktop local | Windows/macOS/Linux local user | `development` or `release` | `desktop-local` | `sqlite` | `node scripts/start.mjs --profile desktop-local --database sqlite` |
| Linux server | technical operations user | `release` | `server` | `postgres` recommended | `node scripts/deploy.mjs --target kubernetes --database postgres` |

The profile does not choose the database. Always set `WAGGLE_STORAGE_DRIVER=sqlite|postgres` or pass `--database sqlite|postgres`.

## Required reading by role

- Development CI/CD and package policy: [CI/CD Manual](./cicd.md)
- Linux server build and deployment: [Linux Server Build and Deployment Manual](./linux-server-build-deploy.md)
- Windows Desktop build and local deployment: [Windows Desktop Build and Deployment Manual](./windows-desktop-build-deploy.md)
- LLM provider/model/API key configuration: [LLM Model Configuration](./model-configuration.md)
- Storage architecture and capability levels: [Storage Profile Architecture](../development/storage-profile-architecture.md)

## Quick start: development package

```bash
corepack pnpm setup
corepack pnpm check
corepack pnpm package:dev
corepack pnpm deploy:smoke -- --environment development --profile developer-lite --database sqlite
corepack pnpm deploy:dev
```

`deploy:dev` plans a local SQLite deployment by default. To actually start the local Control Plane, run:

```bash
node scripts/deploy.mjs --environment development --target local --profile developer-lite --database sqlite --apply
```

## Quick start: release package

```bash
corepack pnpm package:release
corepack pnpm deploy:release
```

`deploy:release` is intentionally safe by default. It prints a Kubernetes/Helm plan with `--dry-run`. Add `--apply` only when deploying to a selected cluster:

```bash
node scripts/deploy.mjs --environment release --target kubernetes --profile server --database postgres --apply
```

## Storage selection

SQLite:

```bash
WAGGLE_PROFILE=desktop-local
WAGGLE_STORAGE_DRIVER=sqlite
WAGGLE_SQLITE_FILE=.waggle/state/desktop/waggle.sqlite
```

PostgreSQL:

```bash
WAGGLE_PROFILE=server
WAGGLE_STORAGE_DRIVER=postgres
WAGGLE_DATABASE_URL=postgresql://waggle:waggle@localhost:5432/waggle
```

Any supported profile can use either driver:

```text
desktop-local    + sqlite   OK
desktop-local    + postgres OK
developer-lite   + sqlite   OK
developer-lite   + postgres OK
developer-server + sqlite   OK
developer-server + postgres OK
server           + sqlite   OK
server           + postgres OK
```

SQLite is the embedded/single-node option. PostgreSQL is the networked/distributed option and is recommended for Linux server and Kubernetes release deployments.

## Package output

Package commands write to `dist/packages/`:

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

Each package includes compiled app/package `dist` directories, `config/`, `charts/`, `docs/`, `scripts/`, `.env.example`, and release metadata.

## Runtime scripts

| Script | Purpose |
| --- | --- |
| `scripts/install.mjs` | Reproducible dependency installation wrapper. |
| `scripts/start.mjs` | Starts Control Plane with explicit environment/profile/database. |
| `scripts/deploy-smoke.mjs` | Creates services, migrates storage, checks health, then exits. |
| `scripts/package.mjs` | Creates development or release package artifacts. |
| `scripts/deploy.mjs` | Produces or applies local/Kubernetes deployment plans. |

## Health and diagnostics

After start, verify:

```bash
curl http://localhost:8080/waggle/v1/health
curl http://localhost:8080/waggle/v1/doctor
curl http://localhost:8080/waggle/v1/system/storage
```

The storage response reports profile, driver, migration/health data, and whether secrets are hidden.

## Safety defaults

Release deployments are fail-closed by design: explicit storage selection, required permission boundaries, Tool Proxy controlled execution, signed-package intent, and no raw model provider keys in run payloads.
