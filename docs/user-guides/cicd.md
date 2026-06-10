# CI/CD Manual

This manual is for Waggle developers and release engineers. It explains the repository CI/CD shape, database selection, build/package commands, and development/release deployment paths for Desktop-style local use and Linux server use.

## Prerequisites

- Node.js `>=24.0.0`
- Corepack enabled
- pnpm `11.1.2` through `corepack`
- GitHub Actions runners use Ubuntu for CI workflows
- PostgreSQL 16 when testing or deploying the `postgres` storage driver
- Helm 3 and Kubernetes access when applying Kubernetes release deployments

Local setup:

```bash
corepack enable
corepack prepare pnpm@11.1.2 --activate
corepack pnpm setup
```

## Required local checks before packaging

```bash
corepack pnpm diagnostics
corepack pnpm test
corepack pnpm typecheck
corepack pnpm build
corepack pnpm check
```

`check` runs diagnostics, tests, typecheck, and build. Use it as the release gate unless you are intentionally running a narrower inner-loop command.

## Database configuration

The database is selected explicitly and is independent from Desktop/Server profile.

| Variable / flag | Values | Purpose |
| --- | --- | --- |
| `WAGGLE_PROFILE` / `--profile` | `desktop-local`, `developer-lite`, `developer-server`, `server` | Runtime/deployment scenario. |
| `WAGGLE_STORAGE_DRIVER` / `--database` | `sqlite`, `postgres` | Storage backend. |
| `WAGGLE_SQLITE_FILE` / `--sqlite-file` | file path | SQLite database path. Required for deterministic local layout. |
| `WAGGLE_DATABASE_URL` / `--database-url` | PostgreSQL URL | Required when using `postgres`. |

SQLite development example:

```bash
WAGGLE_PROFILE=developer-lite \
WAGGLE_STORAGE_DRIVER=sqlite \
WAGGLE_SQLITE_FILE=.waggle/state/development/waggle.sqlite \
node scripts/start.mjs --environment development --database sqlite
```

PostgreSQL release example:

```bash
export WAGGLE_PROFILE=server
export WAGGLE_STORAGE_DRIVER=postgres
export WAGGLE_DATABASE_URL=postgresql://waggle:waggle@localhost:5432/waggle
node scripts/start.mjs --environment release --database postgres
```

## Development workflow

The development workflow is optimized for fast feedback and local debugging.

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database sqlite
node scripts/deploy.mjs --environment development --target local --database sqlite --dry-run
```

GitHub workflow:

- File: `.github/workflows/development.yml`
- Triggers: `push` to `main`, pull requests to `main`, manual dispatch
- Jobs:
  - `dev-sqlite`: install, build development package, SQLite smoke, local deploy plan
  - `dev-postgres`: PostgreSQL service container, TypeScript build, PostgreSQL smoke

Development package output:

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
```

## Release workflow

The release workflow is the packaging and deploy-plan gate for tagged or manually dispatched releases.

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database sqlite
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target kubernetes --profile server --database postgres --dry-run
```

GitHub workflow:

- File: `.github/workflows/release.yml`
- Triggers: `v*` tags and manual dispatch
- Validates tag/version alignment when running from a tag
- Runs `corepack pnpm check`
- Smoke-tests release startup with SQLite and PostgreSQL
- Packages release bundle
- Prints Kubernetes release deploy plan
- Uploads `dist/packages/` as workflow artifact

Release package output:

```text
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

## Desktop package path

Waggle currently packages the compiled Control Plane/runtime assets, not a native Windows installer. For Desktop-style use, use profile `desktop-local` and SQLite.

Development Desktop package:

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite
```

Release Desktop package:

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile desktop-local --database sqlite
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle/state/release-desktop/waggle.sqlite
```

## Linux server package path

For Linux server deployments, build the release package and deploy with PostgreSQL.

```bash
corepack pnpm package:release
export WAGGLE_DATABASE_URL=postgresql://waggle:<password>@<host>:5432/waggle
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target kubernetes --profile server --database postgres --dry-run
```

Apply only after checking cluster context, namespace, image, database secret, and release values:

```bash
node scripts/deploy.mjs --environment release --target kubernetes --profile server --database postgres --apply
```

## Development vs release configuration

| Concern | Development | Release |
| --- | --- | --- |
| `WAGGLE_DEPLOYMENT_ENV` | `development` | `release` |
| Common profile | `developer-lite` or `desktop-local` | `server` or `desktop-local` for local release |
| Common database | SQLite first; PostgreSQL smoke in CI | PostgreSQL for Linux server; SQLite allowed for local Desktop |
| Package command | `corepack pnpm package:dev` | `corepack pnpm package:release` |
| Deploy command | `corepack pnpm deploy:dev` or explicit local apply | `corepack pnpm deploy:release` then explicit `--apply` |
| CI trigger | push/PR/manual | tag/manual |
| Safety posture | fast feedback | full check + smoke + dry-run deploy plan |

## Artifact contents

`scripts/package.mjs` includes:

- root `package.json`, lockfile, workspace file, `README.md`, `.env.example`
- `config/`
- `charts/`
- `docs/`
- `scripts/`
- `dist/waggle.manifest.json`
- compiled `dist` output for Control Plane, Runner, CLI, Dev Console, protocol, core, and runtime-pi packages
- `release-manifest.json`

## Release checklist

1. Confirm `package.json` version is final.
2. Run `corepack pnpm check` locally or through CI.
3. Verify SQLite and PostgreSQL smoke tests.
4. Build release package.
5. Inspect `dist/packages/waggle-<version>-release/release-manifest.json`.
6. For Kubernetes, verify Helm values and database secret.
7. Run dry-run deploy plan.
8. Apply deployment only after explicit approval.

## SDK publishing boundary

The public SDK is released from the sibling `waggle-sdk` repository. Waggle Control Plane packaging does not publish `@crewbeelab/waggle-sdk`; SDK publishing is handled by `waggle-sdk/.github/workflows/publish.yml`.
