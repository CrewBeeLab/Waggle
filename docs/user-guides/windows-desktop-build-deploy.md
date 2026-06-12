# Windows Desktop Build and Deployment Manual

This manual covers two Windows local paths:

1. **SQLite Desktop Local**: local Node process, zero external database, default Desktop path.
2. **PostgreSQL Advanced Local**: Docker Compose + PostgreSQL, used by developers for fast server-like verification.

A native Windows installer is not part of the current package. Future macOS local packaging should follow the same SQLite Desktop Local principles.

## Path A: SQLite Desktop Local

| Component | Recommendation |
| --- | --- |
| OS | Windows 10/11 |
| Shell | PowerShell 5.1+ or PowerShell 7 |
| Node.js | `>=24.0.0` |
| Package manager | pnpm `11.1.2` through Corepack |
| Profile | `desktop-local` |
| Database | SQLite |
| Runtime | Local Node process |

### 1. Prepare Windows

```powershell
node --version
corepack enable
corepack prepare pnpm@11.1.2 --activate
corepack pnpm --version
```

Clone and install:

```powershell
git clone <waggle-repo-url> waggle
Set-Location -LiteralPath .\waggle
corepack pnpm setup
```

### 2. Configure SQLite Desktop state

```powershell
$env:WAGGLE_DEPLOYMENT_ENV = "development"
$env:WAGGLE_PROFILE = "desktop-local"
$env:WAGGLE_STORAGE_DRIVER = "sqlite"
$env:WAGGLE_SQLITE_FILE = ".waggle\state\desktop\waggle.sqlite"
$env:WAGGLE_HTTP_HOST = "127.0.0.1"
$env:WAGGLE_HTTP_PORT = "8080"
```

SQLite files are created by `scripts/start.mjs` if the parent directory does not exist.

### 3. Configure model provider

```powershell
$env:WAGGLE_MODEL_PROVIDER_ID = "zai"
$env:WAGGLE_MODEL_ID = "glm-5.1"
$env:WAGGLE_MODEL_BASE_URL = "https://open.bigmodel.cn/api/coding/paas/v4"
$env:WAGGLE_MODEL_CREDENTIAL_ENV = "ZAI_API_KEY"
$env:WAGGLE_MODEL_THINKING_LEVEL = "medium"
$env:ZAI_API_KEY = "<real-provider-key>"
```

Waggle stores model credential references, not raw provider keys in run records.

### 4. Build, install, and run locally

```powershell
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

Verify from another terminal:

```powershell
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/system/storage
```

### 5. Build a Desktop package

Development package:

```powershell
corepack pnpm package:dev
```

Release-quality local package:

```powershell
corepack pnpm check
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile desktop-local --database sqlite
```

Expected output:

```text
dist\packages\waggle-<version>-development\
dist\packages\waggle-<version>-development.tgz
dist\packages\waggle-<version>-release\
dist\packages\waggle-<version>-release.tgz
```

Start from the repository root or unpacked package directory:

```powershell
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle\state\release-desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

## Path B: PostgreSQL Advanced Local on Windows

Use this path when a developer needs PostgreSQL behavior and server-like packaging on Windows. It requires Docker Desktop or another Docker Engine compatible with `docker compose`.

| Component | Recommendation |
| --- | --- |
| OS | Windows 10/11 |
| Container runtime | Docker Desktop with Compose |
| Profile | `developer-lite` for fast local verification, `server` for release-like verification |
| Database | PostgreSQL in Compose |
| Runtime | Docker Compose services |

### 1. Prepare Docker

```powershell
docker --version
docker compose version
```

### 2. Configure local Compose variables

Use PowerShell variables or a `.env` file. Example:

```powershell
$env:WAGGLE_DEPLOYMENT_ENV = "development"
$env:WAGGLE_PROFILE = "developer-lite"
$env:WAGGLE_HTTP_PORT = "8080"
$env:POSTGRES_USER = "waggle"
$env:POSTGRES_PASSWORD = "waggle"
$env:POSTGRES_DB = "waggle"
$env:WAGGLE_DATABASE_URL = "postgresql://waggle:waggle@postgres:5432/waggle"
```

### 3. Build package and run PostgreSQL smoke

```powershell
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
```

### 4. Plan and apply Compose deployment

```powershell
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

Equivalent direct command:

```powershell
docker compose -f docker-compose.yml up -d --build
```

Verify:

```powershell
docker compose ps
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/system/storage
```

Stop when finished:

```powershell
docker compose down
```

Use `docker compose down -v` only when you intentionally want to remove the PostgreSQL volume.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `Missing apps/control-plane/dist/main.js` | Run `corepack pnpm build:ts` or a package command first. |
| SQLite path fails | Use a writable path and quote paths containing spaces. |
| Docker Compose cannot start | Confirm Docker Desktop is running and WSL2/virtualization is enabled. |
| PostgreSQL is unhealthy | Check `docker compose logs postgres` and credentials. |
| Health endpoint not reachable | Confirm host/port and that the local process or Compose service is still running. |
| Model auth fails | Confirm `WAGGLE_MODEL_CREDENTIAL_ENV` names an env var containing the real key. |
