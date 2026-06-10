# Windows Desktop Build and Deployment Manual

This manual is for Windows Desktop users who build and run Waggle locally. Waggle currently provides a local Control Plane package and start scripts; a native Windows installer is not part of the current package.

## Recommended Desktop shape

| Component | Recommendation |
| --- | --- |
| OS | Windows 10/11 |
| Shell | PowerShell 5.1+ or PowerShell 7 |
| Node.js | `>=24.0.0` |
| Package manager | pnpm `11.1.2` through Corepack |
| Environment | `development` for local development, `release` for packaged local use |
| Profile | `desktop-local` |
| Database | SQLite |

## 1. Prepare Windows

Install Node.js 24+, then enable Corepack:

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

## 2. Configure local SQLite

For Desktop, use explicit SQLite configuration. Example PowerShell session variables:

```powershell
$env:WAGGLE_DEPLOYMENT_ENV = "development"
$env:WAGGLE_PROFILE = "desktop-local"
$env:WAGGLE_STORAGE_DRIVER = "sqlite"
$env:WAGGLE_SQLITE_FILE = ".waggle\state\desktop\waggle.sqlite"
$env:WAGGLE_HTTP_HOST = "127.0.0.1"
$env:WAGGLE_HTTP_PORT = "8080"
```

SQLite files are created by `scripts/start.mjs` if the parent directory does not exist.

## 3. Configure model provider

Set the default model and keep the real API key in an environment variable:

```powershell
$env:WAGGLE_MODEL_PROVIDER_ID = "zai"
$env:WAGGLE_MODEL_ID = "glm-5.1"
$env:WAGGLE_MODEL_BASE_URL = "https://open.bigmodel.cn/api/coding/paas/v4"
$env:WAGGLE_MODEL_CREDENTIAL_ENV = "ZAI_API_KEY"
$env:WAGGLE_MODEL_THINKING_LEVEL = "medium"
$env:ZAI_API_KEY = "<real-provider-key>"
```

Do not put raw API keys in Run requests or repository files. Waggle stores model credential references, not raw provider keys.

## 4. Build for local development

```powershell
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

Open another terminal and verify:

```powershell
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/system/storage
```

## 5. Build a Desktop development package

```powershell
corepack pnpm package:dev
```

Expected output:

```text
dist\packages\waggle-<version>-development\
dist\packages\waggle-<version>-development.tgz
```

Start from the package directory or repository root with explicit Desktop settings:

```powershell
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

## 6. Build a Desktop release package

Use the full release gate when producing a release-quality local package:

```powershell
corepack pnpm check
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile desktop-local --database sqlite
```

Start release local package:

```powershell
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle\state\release-desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

## 7. Local deploy plan/apply

Print the local plan:

```powershell
node scripts/deploy.mjs --environment development --target local --profile desktop-local --database sqlite --dry-run
```

Start through the deploy wrapper:

```powershell
node scripts/deploy.mjs --environment development --target local --profile desktop-local --database sqlite --apply
```

## 8. PostgreSQL on Desktop

PostgreSQL is supported with `desktop-local`, but it is not the recommended zero-config Desktop path. If needed:

```powershell
$env:WAGGLE_DATABASE_URL = "postgresql://waggle:waggle@localhost:5432/waggle"
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database postgres
node scripts/start.mjs --environment development --profile desktop-local --database postgres
```

## 9. Troubleshooting

| Symptom | Check |
| --- | --- |
| `Missing apps/control-plane/dist/main.js` | Run `corepack pnpm build:ts` or `corepack pnpm package:dev` first. |
| SQLite path fails | Use a writable path and quote paths containing spaces. |
| Health endpoint not reachable | Confirm host/port and that the start process is still running. |
| Model auth fails | Confirm `$env:WAGGLE_MODEL_CREDENTIAL_ENV` points to an env var that contains the real key. |
| PowerShell command path issues | Use `-LiteralPath` for paths with spaces and quote values. |
