# Windows Desktop 构建与部署手册

本文覆盖两条 Windows 本地路径：

1. **SQLite Desktop Local**：本机 Node 进程、无外部数据库，是默认 Desktop 路径。
2. **PostgreSQL Advanced Local**：Docker Compose + PostgreSQL，用于开发过程中的快速服务端形态验证。

当前包不包含原生 Windows 安装器。未来 macOS 本地包也应沿用 SQLite Desktop Local 的低门槛原则。

## 路径 A：SQLite Desktop Local

| 组件 | 建议 |
| --- | --- |
| OS | Windows 10/11 |
| Shell | PowerShell 5.1+ 或 PowerShell 7 |
| Node.js | `>=24.0.0` |
| 包管理器 | 通过 Corepack 使用 pnpm `11.1.2` |
| Profile | `desktop-local` |
| Database | SQLite |
| Runtime | 本机 Node 进程 |

### 1. 准备 Windows

```powershell
node --version
corepack enable
corepack prepare pnpm@11.1.2 --activate
corepack pnpm --version
```

克隆仓库并安装依赖：

```powershell
git clone <waggle-repo-url> waggle
Set-Location -LiteralPath .\waggle
corepack pnpm setup
```

### 2. 配置 SQLite Desktop 状态

```powershell
$env:WAGGLE_DEPLOYMENT_ENV = "development"
$env:WAGGLE_PROFILE = "desktop-local"
$env:WAGGLE_STORAGE_DRIVER = "sqlite"
$env:WAGGLE_SQLITE_FILE = ".waggle\state\desktop\waggle.sqlite"
$env:WAGGLE_HTTP_HOST = "127.0.0.1"
$env:WAGGLE_HTTP_PORT = "8080"
```

如果父目录不存在，`scripts/start.mjs` 会创建 SQLite 文件路径。

### 3. 配置模型 provider

```powershell
$env:WAGGLE_MODEL_PROVIDER_ID = "zai"
$env:WAGGLE_MODEL_ID = "glm-5.1"
$env:WAGGLE_MODEL_BASE_URL = "https://open.bigmodel.cn/api/coding/paas/v4"
$env:WAGGLE_MODEL_CREDENTIAL_ENV = "ZAI_API_KEY"
$env:WAGGLE_MODEL_THINKING_LEVEL = "medium"
$env:ZAI_API_KEY = "<real-provider-key>"
```

Waggle 存储模型凭据引用，不会把原始 provider key 写入 run 记录。

### 4. 构建、安装并本地运行

```powershell
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

打开另一个终端验证：

```powershell
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/system/storage
```

### 5. 构建 Desktop 包

开发包：

```powershell
corepack pnpm package:dev
```

release 质量本地包：

```powershell
corepack pnpm check
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile desktop-local --database sqlite
```

预期输出：

```text
dist\packages\waggle-<version>-development\
dist\packages\waggle-<version>-development.tgz
dist\packages\waggle-<version>-release\
dist\packages\waggle-<version>-release.tgz
```

从仓库根目录或解压后的包目录启动：

```powershell
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle\state\release-desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

## 路径 B：Windows PostgreSQL Advanced Local

当开发者需要在 Windows 本机验证 PostgreSQL 行为和 server-like 打包部署时使用此路径。它需要 Docker Desktop 或兼容 `docker compose` 的 Docker Engine。

| 组件 | 建议 |
| --- | --- |
| OS | Windows 10/11 |
| Container runtime | Docker Desktop with Compose |
| Profile | 快速本地验证用 `developer-lite`，接近 release 验证用 `server` |
| Database | Compose 中的 PostgreSQL |
| Runtime | Docker Compose services |

### 1. 准备 Docker

```powershell
docker --version
docker compose version
```

### 2. 配置本地 Compose 变量

可以使用 PowerShell 环境变量或 `.env` 文件。示例：

```powershell
$env:WAGGLE_DEPLOYMENT_ENV = "development"
$env:WAGGLE_PROFILE = "developer-lite"
$env:WAGGLE_HTTP_PORT = "8080"
$env:POSTGRES_USER = "waggle"
$env:POSTGRES_PASSWORD = "waggle"
$env:POSTGRES_DB = "waggle"
$env:WAGGLE_DATABASE_URL = "postgresql://waggle:waggle@postgres:5432/waggle"
```

### 3. 构建包并运行 PostgreSQL smoke

```powershell
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
```

### 4. 生成并应用 Compose 部署

```powershell
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

等价直接命令：

```powershell
docker compose -f docker-compose.yml up -d --build
```

验证：

```powershell
docker compose ps
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/system/storage
```

使用完停止：

```powershell
docker compose down
```

只有在明确要删除 PostgreSQL 数据卷时才使用 `docker compose down -v`。

## 故障排查

| 现象 | 检查项 |
| --- | --- |
| `Missing apps/control-plane/dist/main.js` | 先运行 `corepack pnpm build:ts` 或 package 命令。 |
| SQLite 路径失败 | 使用可写路径，并为包含空格的路径加引号。 |
| Docker Compose 无法启动 | 确认 Docker Desktop 正在运行，且已启用 WSL2 / 虚拟化。 |
| PostgreSQL 不健康 | 查看 `docker compose logs postgres` 和数据库凭据。 |
| Health endpoint 不可达 | 确认 host / port，并确认本机进程或 Compose 服务仍在运行。 |
| 模型认证失败 | 确认 `WAGGLE_MODEL_CREDENTIAL_ENV` 指向包含真实 key 的环境变量。 |
