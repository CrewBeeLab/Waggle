# Linux Server Build and Deployment Manual

This manual is for technical operations users who build, package, and deploy Waggle on Linux servers or Kubernetes.

## Recommended production shape

| Component | Recommendation |
| --- | --- |
| OS | Linux server or Kubernetes nodes |
| Node.js | `>=24.0.0` |
| Package manager | pnpm `11.1.2` through Corepack |
| Environment | `release` |
| Profile | `server` |
| Database | PostgreSQL for server deployments |
| Deployment target | Kubernetes + Helm for managed server environments |

SQLite is valid on Linux for single-node evaluation, but PostgreSQL is the recommended server backend because it supports the networked/distributed operational model.

## 1. Prepare the server

Install Node.js 24+, Corepack, Git, and PostgreSQL client tooling as appropriate for your distribution.

```bash
node --version
corepack enable
corepack prepare pnpm@11.1.2 --activate
corepack pnpm --version
```

Clone the repository and install dependencies:

```bash
git clone <waggle-repo-url> waggle
cd waggle
corepack pnpm setup
```

## 2. Configure PostgreSQL

Create a database and user using your organization standard. Example only:

```sql
CREATE USER waggle WITH PASSWORD 'replace-me';
CREATE DATABASE waggle OWNER waggle;
```

Set the database URL on the server or in your secret manager:

```bash
export WAGGLE_DATABASE_URL='postgresql://waggle:replace-me@postgres.example.internal:5432/waggle'
```

For Kubernetes, create a secret matching the Helm values:

```bash
kubectl create namespace waggle-release
kubectl -n waggle-release create secret generic waggle-postgres \
  --from-literal=database-url='postgresql://waggle:replace-me@postgres.example.internal:5432/waggle'
```

Default chart keys:

```yaml
waggle:
  storage:
    driver: postgres
    postgres:
      databaseUrlSecretName: waggle-postgres
      databaseUrlSecretKey: database-url
```

## 3. Configure model provider

Waggle does not store raw LLM provider keys in run records. Configure the default model through environment variables and store the real key in the server secret store/environment.

```bash
export WAGGLE_MODEL_PROVIDER_ID=zai
export WAGGLE_MODEL_ID=glm-5.1
export WAGGLE_MODEL_BASE_URL=https://open.bigmodel.cn/api/coding/paas/v4
export WAGGLE_MODEL_CREDENTIAL_ENV=ZAI_API_KEY
export WAGGLE_MODEL_THINKING_LEVEL=medium
export ZAI_API_KEY='<real-provider-key>'
```

See [LLM Model Configuration](./model-configuration.md) for the complete contract.

## 4. Build and package

Run the full release gate:

```bash
corepack pnpm check
corepack pnpm package:release
```

Expected package:

```text
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

## 5. Smoke test storage

PostgreSQL smoke:

```bash
node scripts/deploy-smoke.mjs \
  --environment release \
  --profile server \
  --database postgres
```

Optional SQLite smoke for local fallback validation:

```bash
node scripts/deploy-smoke.mjs \
  --environment release \
  --profile server \
  --database sqlite
```

## 6. Start a local Linux server process

For a non-Kubernetes Linux server process:

```bash
export WAGGLE_DEPLOYMENT_ENV=release
export WAGGLE_PROFILE=server
export WAGGLE_STORAGE_DRIVER=postgres
export WAGGLE_HTTP_HOST=0.0.0.0
export WAGGLE_HTTP_PORT=8080
export WAGGLE_DATABASE_URL='postgresql://waggle:replace-me@postgres.example.internal:5432/waggle'

node scripts/start.mjs --environment release --profile server --database postgres --host 0.0.0.0 --port 8080
```

Check health:

```bash
curl http://localhost:8080/waggle/v1/health
curl http://localhost:8080/waggle/v1/doctor
curl http://localhost:8080/waggle/v1/system/storage
```

## 7. Kubernetes deployment plan

Generate a dry-run plan:

```bash
node scripts/deploy.mjs \
  --environment release \
  --target kubernetes \
  --profile server \
  --database postgres \
  --release waggle-release \
  --namespace waggle-release \
  --dry-run
```

Apply after explicit operator approval:

```bash
node scripts/deploy.mjs \
  --environment release \
  --target kubernetes \
  --profile server \
  --database postgres \
  --release waggle-release \
  --namespace waggle-release \
  --apply
```

The script executes:

```text
helm upgrade --install <release> charts/waggle --namespace <namespace> --create-namespace ...
```

## 8. Operational checks

After deployment:

```bash
kubectl -n waggle-release get pods
kubectl -n waggle-release get svc
kubectl -n waggle-release logs deploy/waggle-control-plane
```

If port-forwarding is acceptable:

```bash
kubectl -n waggle-release port-forward svc/waggle-control-plane 8080:8080
curl http://localhost:8080/waggle/v1/health
```

Verify storage state:

```bash
curl http://localhost:8080/waggle/v1/system/storage
```

## 9. Upgrade and rollback

Upgrade path:

1. Build and verify the new release package.
2. Run PostgreSQL deploy smoke against the target database or staging equivalent.
3. Generate Kubernetes dry-run plan.
4. Apply after approval.
5. Verify `/waggle/v1/health`, `/waggle/v1/doctor`, and `/waggle/v1/system/storage`.

Rollback is currently handled at the deployment layer with Helm revision rollback and database backup/restore procedures controlled by the operator. Do not downgrade across incompatible migration boundaries without an explicit migration plan.

## 10. Troubleshooting

| Symptom | Check |
| --- | --- |
| Startup fails with PostgreSQL | Confirm `WAGGLE_DATABASE_URL` is present and reachable. |
| Storage health not healthy | Run `node scripts/deploy-smoke.mjs --database postgres` with the same env. |
| Kubernetes deploy only prints a plan | This is expected without `--apply`. |
| Wrong profile/database appears | Check both env vars and CLI flags; CLI flags override script defaults. |
| Model provider auth fails | Confirm `WAGGLE_MODEL_CREDENTIAL_ENV` names the env var that contains the real key. |
