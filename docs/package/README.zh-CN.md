# Waggle 安装包用户与运维手册

本文面向使用 `waggle-<version>-<channel>.tgz` 安装包的部署与运维人员。源码构建、CI/CD、架构设计和 internal 文档不包含在安装包内；如需研发文档，请查看源码仓库的完整 `docs/` 目录。

Waggle Desktop、Honeydo 或其他外部产品通过 `@crewbeelab/waggle-sdk` 接入 Waggle；见 [Waggle SDK 外部产品接入简明指南](./sdk-integration.zh-CN.md)。

## 包含模块

| 模块 | 包内位置 | 运行方式 | 说明 |
| --- | --- | --- | --- |
| Control Plane | `apps/control-plane/dist/` | 本机 Node 进程或 Docker 容器 | Waggle HTTP API、健康检查、Doctor、项目 / 会话 / Run / Evidence / Tool Proxy 治理入口。 |
| Protocol / Core / Runtime | `packages/*/dist/` | 由 Control Plane 加载 | 协议契约、存储、权限、RunPermissionBoundary、Tool Proxy、runtime adapter。 |
| PostgreSQL | `docker-compose.yml` 中的 `postgres` 服务 | Docker Compose | Advanced Local / Server Single Node 的持久化数据库。 |
| 启动与部署脚本 | `scripts/*.mjs` | Node.js | 安装依赖、启动本机进程、执行 Compose 部署、重启服务、smoke 验证。 |
| 配置样例 | `.env.example`、`config/` | 文件配置 | 环境变量、工具注册、ProductIntegration、worker/sandbox 示例配置。 |

当前 P0 包不包含普通用户图形界面；访问方式为 HTTP API。

## 环境资源与端口

| 部署形态 | 必需资源 | 默认端口 | 数据 |
| --- | --- | --- | --- |
| Desktop Local | Node.js `>=24`、Corepack/pnpm | Control Plane `8080` | SQLite 文件，默认位于 `.waggle/state/...` |
| Advanced Local | Windows / 私有机器、Docker Desktop 或 Docker Engine + Compose | Control Plane `8080`，PostgreSQL `5432` | Compose project `crewbeelab-waggle`，named volume `waggle-postgres-data` |
| Server Single Node | Linux VM / 服务器、Docker Engine + Compose | Control Plane `8080`，PostgreSQL `5432` | Compose project `crewbeelab-waggle`，named volume `waggle-postgres-data`，生产需配置备份 |

端口可通过 `.env` 调整：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `WAGGLE_HTTP_PORT` | `8080` | Control Plane 对外 HTTP 端口。 |
| `WAGGLE_POSTGRES_PORT` | `5432` | PostgreSQL 暴露到宿主机的端口。 |

## Compose 项目名与数据持久化

安装包固定 Docker Compose project name 为 `crewbeelab-waggle`。helper 脚本会把该 project name 传给 Docker Compose；`docker-compose.yml` 也声明同名 project，直接运行 `docker compose -f docker-compose.yml ...` 时不再依赖包目录名。PostgreSQL 数据保存在该 project 下的 named volume `waggle-postgres-data` 中。

以下操作会保留 PostgreSQL 数据：

- `node scripts/deploy.mjs ... --target compose ... --apply`
- `node scripts/restart.mjs --target compose`
- `docker compose -f docker-compose.yml up -d --build`
- `docker compose -f docker-compose.yml down`

这些命令只会重建 / 重启容器，不会删除数据库 volume。只有在同一 project 下执行 `docker compose -f docker-compose.yml down -v` 才会删除 PostgreSQL 数据。若需要复用早期未固定 project name 的旧部署，运行 helper 脚本时传入 `--project-name <old-project>`，或先设置 `WAGGLE_COMPOSE_PROJECT_NAME=<old-project>`。直接运行 Compose 时，使用 `docker compose --project-name <old-project> -f docker-compose.yml ...`，或设置 `COMPOSE_PROJECT_NAME=<old-project>`。

## 关键配置

复制配置模板：

```bash
cp .env.example .env
```

常用配置：

| 变量 | 说明 | 常用值 |
| --- | --- | --- |
| `WAGGLE_DEPLOYMENT_ENV` | 运行环境 | `development` 或 `release` |
| `WAGGLE_PROFILE` | 部署 profile | `desktop-local`、`developer-lite`、`server` |
| `WAGGLE_STORAGE_DRIVER` | 存储驱动 | `sqlite` 或 `postgres` |
| `WAGGLE_SQLITE_FILE` | SQLite 文件路径 | `.waggle/state/desktop/waggle.sqlite` |
| `WAGGLE_DATABASE_URL` | PostgreSQL 连接串 | Compose 内部使用 `postgresql://waggle:waggle@postgres:5432/waggle` |
| `WAGGLE_COMPOSE_PROJECT_NAME` | 可选 Compose project 覆盖 | 默认 `crewbeelab-waggle`；仅在复用旧 project 数据时改为旧 project name |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | PostgreSQL 初始化配置 | 按部署环境设置 |
| `WAGGLE_MODEL_PROVIDER_ID` / `WAGGLE_MODEL_ID` / `WAGGLE_MODEL_BASE_URL` | LLM provider/model 配置 | 按接入模型设置 |
| `WAGGLE_MODEL_CREDENTIAL_ENV` | 保存真实模型 key 的环境变量名 | 例如 `ZAI_API_KEY` |

生产环境不要把真实 key 写入仓库或文档；使用环境变量、部署 secret 或组织密钥管理系统注入。

## 安装

解压安装包并进入目录：

```bash
tar -xzf waggle-0.7.0-release.tgz
cd waggle-0.7.0-release
```

安装运行依赖：

```bash
node scripts/install.mjs --production
```

| 命令 | 用途 |
| --- | --- |
| `tar -xzf ...` | 解压安装包，生成可运行目录。 |
| `cd waggle-...` | 进入包目录；后续命令均在该目录执行。 |
| `node scripts/install.mjs --production` | 按 lockfile 安装生产运行依赖。 |

## Desktop Local：SQLite 本机进程

适用于本机桌面、零外部服务使用。

启动：

```bash
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8080
```

停止：

```text
Ctrl+C
```

重启：

```bash
node scripts/restart.mjs --target local --environment release --profile desktop-local --database sqlite --host 127.0.0.1 --port 8080
```

注意：本机进程以当前终端前台进程运行；`restart.mjs --target local` 不会终止另一个正在运行的前台进程。

## Advanced Local / Server Single Node：Docker Compose + PostgreSQL

适用于 Windows Advanced Local、私有单机生产、Linux Server Single Node。

部署前检查：

```bash
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
```

生成部署计划：

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
```

应用部署：

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --project-name crewbeelab-waggle --apply
```

| 命令 | 用途 |
| --- | --- |
| `deploy-smoke.mjs` | 验证 PostgreSQL 连接、迁移和 Control Plane 健康状态。 |
| `deploy.mjs --dry-run` | 输出 Compose 部署计划，不启动容器。 |
| `deploy.mjs --apply` | 执行 Compose 部署，构建镜像并启动 / 更新 `postgres` 与 `control-plane` 服务。 |

等价直接命令：

```bash
docker compose -f docker-compose.yml up -d --build
```

适用于 `.env` 与 Compose 文件已完成审核的运维场景。

## 查看状态、关闭与重启

查看服务：

```bash
docker compose -f docker-compose.yml ps
```

查看日志：

```bash
docker compose -f docker-compose.yml logs control-plane
docker compose -f docker-compose.yml logs postgres
```

重启 / 刷新镜像和服务：

```bash
node scripts/restart.mjs --target compose
```

重启 / 保持服务运行但不重新构建镜像：

```bash
node scripts/restart.mjs --target compose --no-build
```

关闭服务并保留数据库数据：

```bash
docker compose -f docker-compose.yml down
```

关闭服务并删除 PostgreSQL 数据：

```bash
docker compose -f docker-compose.yml down -v
```

仅在明确需要清空本地数据库时使用 `down -v`。

## 访问与健康检查

PowerShell：

```powershell
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8080/waggle/v1/system/storage
```

Bash / curl：

```bash
curl http://127.0.0.1:8080/waggle/v1/health
curl http://127.0.0.1:8080/waggle/v1/doctor
curl http://127.0.0.1:8080/waggle/v1/system/storage
```

预期结果：

| Endpoint | 用途 |
| --- | --- |
| `/waggle/v1/health` | 服务存活与存储健康状态。 |
| `/waggle/v1/doctor` | 兼容性、runtime、storage 和配置诊断。 |
| `/waggle/v1/system/storage` | 当前 storage profile、driver、capabilities、migration 和 secret 隐藏状态。 |

## 备份、升级与回滚

适用于 Compose 生产形态，包括 Advanced Local release 和 Server Single Node。

1. 构建并验证新 release 包。
2. 使用组织标准流程备份 PostgreSQL，例如 `pg_dump` 或托管备份。
3. 运行 PostgreSQL `deploy-smoke`。
4. 应用 Compose 部署。
5. 验证 health、doctor、storage endpoint。
6. 如 migration 不向后兼容，回滚需恢复旧镜像 / 旧包和匹配的数据库备份。
