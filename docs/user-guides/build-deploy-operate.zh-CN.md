# Waggle 构建、部署与运维

本文是 Waggle 在各支持环境中的唯一用户 / 运维执行手册，覆盖构建、打包、部署、重启和运维。

当前支持三条路径：

| 路径 | 使用场景 | 运行形态 | 数据库 | 主命令 |
| --- | --- | --- | --- | --- |
| Desktop Local | 本机桌面使用，无外部服务 | 本机 Node 进程 | SQLite | `node scripts/start.mjs --database sqlite` |
| Advanced Local | 本机 / 私有单机部署、开发验证，或可接受 Docker Compose 运维的小规模生产 | Docker Compose | PostgreSQL | `node scripts/deploy.mjs --target compose --database postgres --apply` |
| Server Single Node | 专用 Linux 服务器 / VM / 外部产品后端接入 | Docker Compose | PostgreSQL | `node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply` |

Kubernetes / k3s / Helm 暂不属于当前默认部署路径。

## 前置要求

| 路径 | 必需软件 |
| --- | --- |
| Desktop Local | Node.js `>=24`、Corepack、pnpm `11.1.2` |
| Advanced Local | Docker Desktop 或 Docker Engine + Compose；只有从源码构建或使用 Node helper 脚本而非直接 `docker compose` 时才需要 Node/Corepack |
| Server Single Node | Docker Engine + Compose；只有从源码构建或使用 Node helper 脚本而非直接 `docker compose` 时才需要 Node/Corepack |

源码初始化：

```bash
corepack enable
corepack prepare pnpm@11.1.2 --activate
corepack pnpm setup
```

## 环境与发布模式

`WAGGLE_DEPLOYMENT_ENV` 描述构建 / 运行模式。`WAGGLE_PROFILE` 描述部署场景。`WAGGLE_STORAGE_DRIVER` 选择数据库。三种路径都可以对应 development 或 release：

| 路径 | Development 模式 | Release 模式 |
| --- | --- | --- |
| Desktop Local | `development + desktop-local + sqlite`；源码运行或 development 包 | `release + desktop-local + sqlite`；面向本机桌面使用的已构建包 |
| Advanced Local | `development + developer-lite + postgres`；本机集成与 server-like 验证 | `release + server + postgres`；当可接受 Docker Compose 运维时，可作为正式本机 / 私有 / 小规模单机生产形态 |
| Server Single Node | `development + server + postgres`；staging / 预发布服务器验证 | `release + server + postgres`；专用服务器 / VM 生产形态 |

Advanced Local 的 release 模式是有效的生产形态。它与 Server Single Node 的区别是运维上下文：前者运行在本机 / 私有机器，而不是专用 Linux 服务器 / VM，因此可用性、备份、访问控制、Docker Desktop/Engine 生命周期需要由产品或运维方接受。

## 配置

使用 Compose 时复制 `.env.example` 为 `.env`。本机进程运行时，可在 shell 中导出同名变量。

常用变量：

| 变量 | 用途 | 典型值 |
| --- | --- | --- |
| `WAGGLE_DEPLOYMENT_ENV` | 部署环境 | `development` 或 `release` |
| `WAGGLE_PROFILE` | 运行 profile | `desktop-local`、`developer-lite` 或 `server` |
| `WAGGLE_HTTP_HOST` | 本机进程监听地址 | 桌面用 `127.0.0.1`，容器用 `0.0.0.0` |
| `WAGGLE_HTTP_PORT` | Control Plane 宿主端口 | `8080` |
| `WAGGLE_STORAGE_DRIVER` | 存储驱动 | `sqlite` 或 `postgres` |
| `WAGGLE_SQLITE_FILE` | SQLite 文件路径 | `.waggle/state/desktop/waggle.sqlite` |
| `WAGGLE_DATABASE_URL` | PostgreSQL URL | Compose 内部为 `postgresql://waggle:waggle@postgres:5432/waggle` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Compose PostgreSQL 配置 | 按部署设置 |
| `WAGGLE_POSTGRES_PORT` | PostgreSQL 宿主端口 | `5432` |

LLM provider 变量见 [model-configuration.zh-CN.md](./model-configuration.zh-CN.md)。

## 构建与打包

发布包前运行 release gate：

```bash
corepack pnpm check
```

打包命令写入 `dist/packages/`：

```bash
corepack pnpm package:dev
corepack pnpm package:release
```

预期输出：

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

每个包包含编译后的 app/package 输出、`config/`、`docs/`、`examples/`、`scripts/`、`.env.example`、`Dockerfile`、`.dockerignore`、`docker-compose.yml`、`PACKAGE-QUICKSTART.zh-CN.md` 和 `release-manifest.json`。

## 路径 A：Desktop Local + SQLite

用于 Windows / 本地桌面零外部服务使用。未来 macOS 本地包也应沿用 SQLite 优先形态。

PowerShell：

```powershell
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

Bash：

```bash
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8080
```

停止：`Ctrl+C`。重启可再次运行同一个 `start.mjs` 命令，或运行：

```bash
node scripts/restart.mjs --target local --environment development --profile desktop-local --database sqlite --host 127.0.0.1 --port 8080
```

## 路径 B：Advanced Local + Docker Compose + PostgreSQL

用于需要 PostgreSQL 与 Docker Compose 的本机 / 私有机器。它同时支持开发验证和正式小规模 / 本机生产。

Development 模式：

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

Release / 生产模式：

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

等价直接命令：

```bash
docker compose -f docker-compose.yml up -d --build
```

不重新构建，仅确保服务运行：

```bash
node scripts/restart.mjs --target compose --no-build
```

## 路径 C：Server Single Node + Docker Compose + PostgreSQL

用于 Linux 服务器或云 VM。该路径可作为外部产品后端接入的服务端 Waggle Control Plane。产品后端仍拥有业务数据和最终业务写入；Waggle 负责 Agent 运行治理、Tool Proxy、RunPermissionBoundary、trace/audit 和确认流程。

准备 `.env` 中的 release/server/PostgreSQL 值和部署 secret，然后运行：

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

如果使用已构建包，解压后在包目录执行同样的 `deploy.mjs` 命令。

如需 TLS、公开域名或集中访问日志，在 Control Plane 前放置 Nginx、Caddy 或组织标准反向代理，并尽量不直接暴露容器端口。

## 访问与健康检查

Control Plane 默认端口 `8080`；Compose PostgreSQL 默认宿主端口 `5432`。

PowerShell：

```powershell
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/system/storage
```

Bash：

```bash
curl http://127.0.0.1:8080/waggle/v1/health
curl http://127.0.0.1:8080/waggle/v1/doctor
curl http://127.0.0.1:8080/waggle/v1/system/storage
```

存储响应应显示预期 profile、driver、migration version、health，并且 `hidesSecrets: true`。

## 运维

Compose 状态与日志：

```bash
docker compose -f docker-compose.yml ps
docker compose -f docker-compose.yml logs control-plane
docker compose -f docker-compose.yml logs postgres
```

停止服务：

```bash
docker compose -f docker-compose.yml down
```

只有明确要删除 PostgreSQL 数据时才执行：

```bash
docker compose -f docker-compose.yml down -v
```

Compose 生产形态备份 / 升级清单，包括 Advanced Local release 和 Server Single Node：

1. 构建并验证新的 release 包。
2. 使用 `pg_dump` 或组织备份流程备份 PostgreSQL。
3. 在 staging 或目标数据库上运行 PostgreSQL deploy smoke。
4. 应用 Compose 部署。
5. 验证 health、doctor、storage endpoint。
6. 如果 migration 不向后兼容，回滚需要恢复旧镜像 / 旧包和匹配的数据库备份。

## 故障排查

| 现象 | 检查项 |
| --- | --- |
| `Missing apps/control-plane/dist/main.js` | 运行 `corepack pnpm build:ts`，或使用已构建包。 |
| SQLite 路径失败 | 使用可写路径；含空格路径需要加引号。 |
| Compose deploy 只打印计划 | 传入 `--apply`；dry-run 是默认安全行为。 |
| Docker Compose 无法启动 | 确认 Docker 正在运行且 `docker compose version` 可用。 |
| PostgreSQL 不健康 | 检查 `docker compose logs postgres`、凭据、端口冲突和 volume 状态。 |
| Control Plane 无法连接 PostgreSQL | Compose 内部 `WAGGLE_DATABASE_URL` 应指向 `postgres:5432`。 |
| 宿主端口不可用 | 修改 `WAGGLE_HTTP_PORT` 或 `WAGGLE_POSTGRES_PORT`。 |
| Health endpoint 不可达 | 确认进程 / 容器正在运行且端口已暴露。 |
| 模型认证失败 | 见 [model-configuration.zh-CN.md](./model-configuration.zh-CN.md)。 |
