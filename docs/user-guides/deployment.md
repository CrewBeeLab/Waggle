# Waggle Deployment Overview

This guide is the top-level entry for Waggle build, package, installation, and deployment decisions. Waggle currently supports three deployment tracks:

1. **Desktop Local**: native local process + SQLite.
2. **Advanced Local**: Docker Compose + PostgreSQL on a developer workstation.
3. **Server Single Node**: Docker Compose + PostgreSQL on a Linux server or VM.

Kubernetes/k3s is intentionally not part of the current default deployment plan.

## Deployment tracks

| Track | Intended user | Runtime shape | Database | Primary command |
| --- | --- | --- | --- | --- |
| Desktop Local | Windows desktop user; future macOS local user | Local Node process | SQLite | `node scripts/start.mjs --profile desktop-local --database sqlite` |
| Advanced Local | Developer / integration engineer | Docker Compose | PostgreSQL | `node scripts/deploy.mjs --target compose --database postgres --apply` |
| Server Single Node | Operator for cloud VM / internal server / external product integration | Docker Compose | PostgreSQL | `corepack pnpm deploy:release` then explicit Compose apply |

The same `Dockerfile` and `docker-compose.yml` are shared by Advanced Local and Server Single Node. They differ through `.env` values, image tags, ports, optional reverse proxy, and backup policy.

## Required reading by role

- CI/CD, package, and release gates: [CI/CD Manual](./cicd.md)
- Windows SQLite Desktop and Windows PostgreSQL quick verification: [Windows Desktop Build and Deployment Manual](./windows-desktop-build-deploy.md)
- Linux server Docker Compose deployment: [Linux Server Docker Compose Build and Deployment Manual](./linux-server-build-deploy.md)
- LLM provider/model/API key configuration: [LLM Model Configuration](./model-configuration.md)
- Storage architecture and capability levels: [Storage Profile Architecture](../development/storage-profile-architecture.md)

## Desktop Local: SQLite

Desktop Local is the default low-friction package shape for Windows local use and future macOS local use.

```powershell
corepack pnpm setup
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

Use this track when the goal is zero external services and one-machine local state.

## Advanced Local: PostgreSQL through Docker Compose

Advanced Local is for developers who need to simulate the server shape on a workstation, including Windows with Docker Desktop.

```powershell
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

This is not the default Desktop path. It is a developer verification path for PostgreSQL behavior, provider integration, and server-like deployment.

## Server Single Node: PostgreSQL through Docker Compose

Server Single Node is for publishing Waggle to a Linux server or cloud VM so it can serve as a cloud-side Agent Control Plane or be integrated by external product backends.

```bash
corepack pnpm check
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
```

Apply only after checking environment variables, image tag, exposed ports, and PostgreSQL backup policy:

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

## Storage selection

SQLite is the Desktop/local embedded option:

```bash
WAGGLE_PROFILE=desktop-local
WAGGLE_STORAGE_DRIVER=sqlite
WAGGLE_SQLITE_FILE=.waggle/state/desktop/waggle.sqlite
```

PostgreSQL is the Compose server option:

```bash
WAGGLE_PROFILE=server
WAGGLE_STORAGE_DRIVER=postgres
WAGGLE_DATABASE_URL=postgresql://waggle:waggle@postgres:5432/waggle
```

## Package output

Package commands write to `dist/packages/`:

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

Each package includes compiled app/package `dist` directories, `config/`, Docker deployment files, `docs/`, `scripts/`, `.env.example`, and release metadata.

## Runtime scripts

| Script | Purpose |
| --- | --- |
| `scripts/start.mjs` | Starts the Control Plane as a local process with explicit environment/profile/database. |
| `scripts/deploy-smoke.mjs` | Creates services, migrates storage, checks health, then exits. |
| `scripts/package.mjs` | Creates development or release package artifacts. |
| `scripts/deploy.mjs` | Produces or applies local process / Docker Compose deployment plans. |

## Health checks

After start, verify:

```bash
curl http://localhost:8080/waggle/v1/health
curl http://localhost:8080/waggle/v1/doctor
curl http://localhost:8080/waggle/v1/system/storage
```

The storage response reports profile, driver, migration/health data, and whether secrets are hidden.
