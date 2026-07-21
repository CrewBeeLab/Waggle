# CI/CD, Checks, and Release Gates

This guide covers CI workflows, required checks, package artifacts, and release gates. For environment-specific commands, use [build-deploy-operate.md](./build-deploy-operate.md).

## Supported release shape

- Desktop Local: SQLite, local Node process.
- Advanced Local and Server Single Node: Docker Compose + PostgreSQL.
- Kubernetes/k3s/Helm is not in the current default pipeline.

## Required local gate

Run before publishing or applying a release deployment:

```bash
corepack pnpm check
```

`check` runs:

```bash
corepack pnpm diagnostics
corepack pnpm test
corepack pnpm typecheck
corepack pnpm build
```

Use narrower commands only for inner-loop development.

## Development startup rule

This is a startup invariant, not an optional freshness optimization. In the framework Windows workspace, an unqualified “start local Waggle” request is incomplete until both of these facts are true:

1. `corepack pnpm package:dev` has rebuilt `dist/packages/waggle-<version>-development/` from the current checkout/worktree;
2. `deploy.mjs --apply` has built the Compose image from that newly generated package and recreated the `crewbeelab-waggle` services.

Container health proves availability, not source freshness. Docker Desktop automatic recovery, `docker compose up -d`, `restart.mjs --target compose --no-build`, and even `docker compose ... --build` executed inside an older package cannot prove that the running container contains current repository source.

During development, every dev-postgres / Docker Compose startup must refresh the running container code from the latest source before verification:

```bash
corepack pnpm package:dev
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

Before running the Compose deploy, confirm the local Docker daemon is running. On Windows development machines, start Docker Desktop first when `docker info` or the deploy script cannot connect to `//./pipe/docker_engine`.

Development Compose services run from Docker images. The required update path is: rebuild the development package, rebuild the Docker image, then recreate the container with Compose. Do not update code by editing or copying files into a running container.

Do not assume an already-running Compose container contains the latest source change. If Desktop or SDK behavior looks stale, first verify the rebuilt `dist/packages/waggle-<version>-development/` artifact contains the expected change, then rebuild the image and recreate the Compose service.

On a Windows development host with an existing Waggle installation, "start Waggle" means the complete refresh-and-start sequence unless the operator explicitly requests a no-build recovery:

1. Build `dist/packages/waggle-<version>-development/` from the current source with `corepack pnpm package:dev`.
2. Start Docker Desktop and wait until `docker info` succeeds. Existing containers and volumes may still be installed while the daemon is stopped.
3. Change to the built development package directory and apply `development + developer-lite + postgres` Compose deployment. This builds the image and starts both PostgreSQL and Control Plane.
4. Verify Compose status, `/health`, `/doctor`, and `/compatibility`. Tool, SSE, or agent-loop work also requires a real run with events and evidence.

`docker compose up -d` or `restart.mjs --target compose --no-build` only recovers the previously built image. It does not satisfy the latest-source development startup rule.

## CI workflows

| Workflow | File | Trigger | Purpose |
| --- | --- | --- | --- |
| Development | `.github/workflows/development.yml` | push/PR to `main`, manual dispatch | Build development package, run SQLite/PostgreSQL smoke checks, print local/Compose deploy plans. |
| Release | `.github/workflows/release.yml` | `v*` tags, manual dispatch | Validate tag/version, run `check`, smoke-test release startup, package release bundle, print Compose deploy plan, upload `dist/packages/`. |
| CI | `.github/workflows/ci.yml` | repository CI trigger | Baseline repository checks. |

## Validation matrix

| Area | Validation |
| --- | --- |
| Source integrity | `diagnostics`, TypeScript build, build manifest verification |
| Unit/contract behavior | `node --test` through `corepack pnpm test` |
| Type safety | `corepack pnpm typecheck` |
| SQLite startup | `scripts/deploy-smoke.mjs --database sqlite` |
| PostgreSQL startup | PostgreSQL service/container plus `scripts/deploy-smoke.mjs --database postgres` |
| Compose plan | `scripts/deploy.mjs --target compose --database postgres --dry-run` |

## Package artifacts

Commands:

```bash
corepack pnpm package:dev
corepack pnpm package:release
```

Outputs:

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

Package contents include:

- root `package.json`, lockfile, workspace/tsconfig files, `workspace.manifest.json`, `README.md`, `.env.example`, `PACKAGE-QUICKSTART.zh-CN.md`
- `Dockerfile`, `.dockerignore`, `docker-compose.yml`
- `config/`, `docs/`, `examples/`, `scripts/`
- `dist/waggle.manifest.json`
- compiled `dist` output for Control Plane, Runner, CLI, Dev Console, protocol, core, and runtime-pi packages
- `release-manifest.json`

## Release checklist

1. Confirm `package.json` version is final.
2. Run `corepack pnpm check` locally or in CI.
3. Build the release package with `corepack pnpm package:release`.
4. Inspect `dist/packages/waggle-<version>-release/release-manifest.json`.
5. Verify SQLite and PostgreSQL smoke checks.
6. Verify Compose dry-run output.
7. Confirm target environment variables, image tag, exposed ports, PostgreSQL volume, and backup policy.
8. Apply deployment only after explicit approval.

## SDK publishing boundary

The public SDK is released from the sibling `waggle-sdk` repository. Waggle Control Plane packaging does not publish `@crewbeelab/waggle-sdk`; SDK publishing is handled by `waggle-sdk/.github/workflows/publish.yml`.
