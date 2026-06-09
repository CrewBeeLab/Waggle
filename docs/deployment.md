# Deployment

Waggle has two deployment tracks: **development** for fast validation and **release** for product packaging. Both tracks use the same Control Plane binary and the same storage contract. The database is selected explicitly with `WAGGLE_STORAGE_DRIVER=sqlite|postgres`; it is not inferred from Desktop or Server profile.

## Quick commands

```bash
corepack pnpm setup
corepack pnpm check
corepack pnpm package:dev
corepack pnpm deploy:smoke -- --database sqlite
corepack pnpm deploy:dev
```

Release package:

```bash
corepack pnpm package:release
corepack pnpm deploy:release
```

`deploy:release` is safe by default: it prints a Kubernetes/Helm deploy plan. Add `--apply` only when intentionally deploying to a cluster.

## Storage selection

SQLite:

```bash
WAGGLE_PROFILE=developer-lite
WAGGLE_STORAGE_DRIVER=sqlite
WAGGLE_SQLITE_FILE=.waggle/state/development/waggle.sqlite
```

PostgreSQL:

```bash
WAGGLE_PROFILE=server
WAGGLE_STORAGE_DRIVER=postgres
WAGGLE_DATABASE_URL=postgresql://waggle:waggle@localhost:5432/waggle
```

Any supported profile can use either driver. SQLite provides embedded/single-node durability. PostgreSQL provides networked/distributed coordination, worker leases, outbox durability, and multi-instance readiness.

## Development CI/CD

`.github/workflows/development.yml` runs on main, pull requests, and manual dispatch. It builds a development package, performs a SQLite deploy smoke test, performs a PostgreSQL deploy smoke test using a service container, and prints a local deploy plan. This is optimized for fast feedback and reproducible local debugging.

Development package output is under `dist/packages/` and contains compiled app/package `dist` directories, config, Helm chart, scripts, docs, and a release manifest.

## Release CI/CD

`.github/workflows/release.yml` runs on `v*` tags or manual dispatch. It validates tag/version alignment, runs the full check suite, smoke-tests both SQLite and PostgreSQL release startup, creates a release package, prints the Kubernetes release deploy plan, and uploads the package artifact.

SDK publishing is handled separately in `waggle-sdk/.github/workflows/publish.yml` and publishes `@crewbeelab/waggle-sdk` to npm.

## Runtime scripts

| Script | Purpose |
| --- | --- |
| `scripts/install.mjs` | Reproducible dependency installation wrapper. |
| `scripts/start.mjs` | Starts Control Plane with explicit environment/profile/database. |
| `scripts/deploy-smoke.mjs` | Creates services, migrates storage, checks health, then exits. |
| `scripts/package.mjs` | Creates development or release package artifacts. |
| `scripts/deploy.mjs` | Produces or applies local/Kubernetes deployment plans. |

## Kubernetes / Helm

The Helm chart exposes:

```yaml
waggle:
  deployment:
    environment: release
    profile: server
  storage:
    driver: postgres
    postgres:
      databaseUrlSecretName: waggle-postgres
      databaseUrlSecretKey: database-url
```

SQLite is also valid in Kubernetes and uses a PVC by default:

```yaml
waggle:
  storage:
    driver: sqlite
    sqlite:
      file: /var/lib/waggle/waggle.sqlite
      persistence:
        enabled: true
```

## Safety defaults

Runtime defaults are security-first: sandbox policy where required, read-only root filesystem for sandboxed workers, no service account token, all Linux capabilities dropped, restricted network policy, default-deny permissions, required RunPermissionBoundary, signed package requirement, and required ProductIntegration.
