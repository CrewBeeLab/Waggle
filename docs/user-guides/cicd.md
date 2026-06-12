# CI/CD Manual

This manual explains Waggle CI/CD, package outputs, deployment plans, and the validation matrix for the current deployment decision:

- SQLite Desktop Local for zero-dependency local use.
- Docker Compose + PostgreSQL for Advanced Local and Server Single Node.
- No Kubernetes/k3s deployment path in the current default pipeline.

## Prerequisites

- Node.js `>=24.0.0`
- Corepack enabled
- pnpm `11.1.2` through `corepack`
- GitHub Actions runners use Ubuntu for CI workflows
- PostgreSQL 16 when testing the `postgres` storage driver
- Docker Compose when applying Advanced Local or Server Single Node deployments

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

## Validation matrix

| Track | CI validation | Deployment validation |
| --- | --- | --- |
| SQLite Desktop Local | `deploy-smoke --database sqlite` | Start local Node process and hit health endpoints |
| PostgreSQL Advanced Local | PostgreSQL service container smoke | `deploy.mjs --target compose --database postgres --dry-run` |
| PostgreSQL Server Single Node | Release PostgreSQL smoke | Compose dry-run in release workflow; apply manually on target host |

## Development workflow

Development CI optimizes for fast feedback.

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database sqlite
node scripts/deploy.mjs --environment development --target local --database sqlite --dry-run
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
```

GitHub workflow:

- File: `.github/workflows/development.yml`
- Triggers: push to `main`, pull requests to `main`, manual dispatch
- Jobs:
  - `dev-sqlite`: install, build development package, SQLite smoke, local deploy plan
  - `dev-postgres`: PostgreSQL service container, TypeScript build, PostgreSQL smoke, Docker Compose deploy plan

## Release workflow

Release CI is the packaging and deployment-plan gate for tags or manually dispatched releases.

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database sqlite
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
```

GitHub workflow:

- File: `.github/workflows/release.yml`
- Triggers: `v*` tags and manual dispatch
- Validates tag/version alignment when running from a tag
- Runs `corepack pnpm check`
- Smoke-tests release startup with SQLite and PostgreSQL
- Packages release bundle
- Prints Docker Compose release deploy plan
- Uploads `dist/packages/` as workflow artifact

## Package outputs

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

`scripts/package.mjs` includes:

- root `package.json`, lockfile, workspace/tsconfig files, `README.md`, `.env.example`
- `Dockerfile`, `.dockerignore`, and `docker-compose.yml`
- `config/`
- `docs/`
- `scripts/`
- `dist/waggle.manifest.json`
- compiled `dist` output for Control Plane, Runner, CLI, Dev Console, protocol, core, and runtime-pi packages
- `release-manifest.json`

## Desktop package path

Desktop-style use relies on profile `desktop-local` and SQLite.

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

## PostgreSQL Advanced Local package path

Advanced Local uses the shared Compose file and is intended for development-time quick server-like verification.

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
```

Apply locally only when Docker Compose is available and you want to start containers:

```bash
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

## Server Single Node release path

Server deployment uses the release package and PostgreSQL through Docker Compose. It is suitable for a cloud VM, an internal server, or a server-side Waggle Control Plane consumed by external product backends.

```bash
corepack pnpm package:release
export WAGGLE_DATABASE_URL=postgresql://waggle:<password>@postgres:5432/waggle
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
```

Apply only after checking host context, image, environment variables, database volume/backup, and exposed ports:

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

## Release checklist

1. Confirm `package.json` version is final.
2. Run `corepack pnpm check` locally or through CI.
3. Verify SQLite and PostgreSQL smoke tests.
4. Build release package.
5. Inspect `dist/packages/waggle-<version>-release/release-manifest.json`.
6. Verify Docker Compose environment, image tag, Postgres volume, and database backup.
7. Run dry-run deploy plan.
8. Apply deployment only after explicit approval.

## SDK publishing boundary

The public SDK is released from the sibling `waggle-sdk` repository. Waggle Control Plane packaging does not publish `@crewbeelab/waggle-sdk`; SDK publishing is handled by `waggle-sdk/.github/workflows/publish.yml`.
