# Linux Server Docker Compose Build and Deployment Manual

This manual is for technical operations users who build, package, and deploy Waggle on a single Linux server. The server track uses Docker Compose with PostgreSQL; Kubernetes/k3s is not part of the current default deployment shape.

## Recommended server shape

| Component | Recommendation |
| --- | --- |
| OS | Linux server or VM |
| Container runtime | Docker Engine with Docker Compose plugin |
| Environment | `release` |
| Profile | `server` |
| Database | PostgreSQL through the shared Compose file |
| Deployment target | Docker Compose single-node service |

Desktop/local users should use the SQLite path. Advanced local users and single-node server operators share the same `Dockerfile` and `docker-compose.yml`; they differ only by environment values, image tags, ports, and optional reverse proxy.

## 1. Prepare the server

Install Docker Engine with the Compose plugin using your organization standard, then verify:

```bash
docker --version
docker compose version
```

Clone the repository or unpack the release package:

```bash
git clone <waggle-repo-url> waggle
cd waggle
```

## 2. Configure environment

Create a server `.env` file. Values below are examples only; use deployment secrets for real credentials.

```bash
WAGGLE_DEPLOYMENT_ENV=release
WAGGLE_PROFILE=server
WAGGLE_HTTP_PORT=8080

POSTGRES_USER=waggle
POSTGRES_PASSWORD=replace-me
POSTGRES_DB=waggle
WAGGLE_DATABASE_URL=postgresql://waggle:replace-me@postgres:5432/waggle

WAGGLE_MODEL_PROVIDER_ID=zai
WAGGLE_MODEL_ID=glm-5.1
WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
WAGGLE_MODEL_THINKING_LEVEL=medium
ZAI_API_KEY=replace-with-real-provider-key
```

The Compose file sets `WAGGLE_STORAGE_DRIVER=postgres` for the server track. Do not use SQLite for the Docker Compose server path.

## 3. Build and verify locally

Before deploying, run the release gate if source is available:

```bash
corepack pnpm check
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
```

If the server only receives an already-built package, run at least the PostgreSQL smoke test against the target environment before switching traffic.

## 4. Plan deployment

`deploy:release` is safe by default and prints the Compose command without starting containers:

```bash
corepack pnpm deploy:release
```

Equivalent explicit command:

```bash
node scripts/deploy.mjs \
  --environment release \
  --target compose \
  --profile server \
  --database postgres \
  --dry-run
```

## 5. Apply deployment

After checking environment variables, image tag, exposed port, and database backup policy:

```bash
node scripts/deploy.mjs \
  --environment release \
  --target compose \
  --profile server \
  --database postgres \
  --apply
```

The script executes:

```text
docker compose -f docker-compose.yml up -d --build
```

## 6. Operational checks

Check containers and logs:

```bash
docker compose ps
docker compose logs control-plane
docker compose logs postgres
```

Check health:

```bash
curl http://localhost:8080/waggle/v1/health
curl http://localhost:8080/waggle/v1/doctor
curl http://localhost:8080/waggle/v1/system/storage
```

The storage response should report profile `server`, driver `postgres`, and healthy migration state.

## 7. Optional reverse proxy

For a single-node server, place Nginx, Caddy, or your organization standard reverse proxy in front of `control-plane` if you need TLS, public hostnames, or centralized access logs. Keep Waggle's direct container port private whenever possible.

## 8. Backup, upgrade, and rollback

The Compose file persists PostgreSQL data in the `waggle-postgres-data` named volume. Before upgrades:

1. Build and verify the new release package.
2. Back up PostgreSQL using your standard `pg_dump` or managed backup process.
3. Run PostgreSQL deploy smoke against staging or the target database.
4. Apply the Compose deployment.
5. Verify `/waggle/v1/health`, `/waggle/v1/doctor`, and `/waggle/v1/system/storage`.

Rollback is currently handled by restoring the previous image/package plus the corresponding database backup when a migration boundary is not backward compatible.

## 9. Troubleshooting

| Symptom | Check |
| --- | --- |
| Compose deploy only prints a plan | This is expected without `--apply`. |
| PostgreSQL is unhealthy | Check `docker compose logs postgres`, credentials, and volume state. |
| Control Plane cannot connect to database | Confirm `WAGGLE_DATABASE_URL` points at `postgres:5432` inside Compose. |
| Host port is unavailable | Set `WAGGLE_HTTP_PORT` or `WAGGLE_POSTGRES_PORT` in `.env`. |
| Model provider auth fails | Confirm `WAGGLE_MODEL_CREDENTIAL_ENV` names the env var that contains the real key. |
