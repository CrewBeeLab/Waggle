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
corepack pnpm install --frozen-lockfile
```

命令说明：

| 命令 | 用途 |
| --- | --- |
| `corepack enable` | 启用 Corepack，让 Node.js 使用仓库声明的包管理器。 |
| `corepack prepare pnpm@11.1.2 --activate` | 下载并激活本仓库要求的 pnpm 版本。 |
| `corepack pnpm install --frozen-lockfile` | 按 `pnpm-lock.yaml` 安装依赖；lockfile 不匹配时失败，避免隐式改依赖。 |

## 环境与发布模式

`WAGGLE_DEPLOYMENT_ENV` 描述构建 / 运行模式。`WAGGLE_PROFILE` 描述部署场景。`WAGGLE_STORAGE_DRIVER` 选择数据库。三种路径都可以对应 development 或 release：

| 路径 | Development 模式 | Release 模式 |
| --- | --- | --- |
| Desktop Local | `development + desktop-local + sqlite`；源码运行或 development 包 | `release + desktop-local + sqlite`；面向本机桌面使用的已构建包 |
| Advanced Local | `development + developer-lite + postgres`；本机集成与 server-like 验证 | `release + server + postgres`；当可接受 Docker Compose 运维时，可作为正式本机 / 私有 / 小规模单机生产形态 |
| Server Single Node | `development + server + postgres`；staging / 预发布服务器验证 | `release + server + postgres`；专用服务器 / VM 生产形态 |

Advanced Local 的 release 模式是有效的生产形态。它与 Server Single Node 的区别是运维上下文：前者运行在本机 / 私有机器，而不是专用 Linux 服务器 / VM，因此可用性、备份、访问控制、Docker Desktop/Engine 生命周期需要由产品或运维方接受。

## 命令来源与执行目录

本文中的命令分为两类：

| 类型 | 执行目录 | 作用 | 典型命令 |
| --- | --- | --- | --- |
| 从源码构建安装包 | Waggle 源码仓库根目录 | 安装依赖、编译 TypeScript、运行检查、生成 `dist/packages/*.tgz` | `corepack pnpm package:release` |
| 从已构建包安装 / 部署 | 解压后的 `waggle-<version>-<channel>/` 目录 | 安装运行依赖、启动本机进程、启动 Docker Compose 服务、查看日志和健康状态 | `node scripts/deploy.mjs ... --apply` |

如果已经拿到 `waggle-<version>-<channel>.tgz`，无需再次执行 `corepack pnpm package:*`；解压后在包目录执行 `install/start/deploy/restart` 脚本。

## Compose 项目名与 PostgreSQL 持久化

Waggle 固定 Docker Compose project name 为 `crewbeelab-waggle`。源码 `docker-compose.yml` 声明该 project name，helper 脚本也默认把它传给 Docker Compose。不同 checkout 目录或不同版本安装包目录不会再生成不同的 project-scoped PostgreSQL volume。

Advanced Local 与 Server Single Node 的默认持久化位置是 project `crewbeelab-waggle` 下的 Compose named volume `waggle-postgres-data`。以下操作会保留数据库数据：

- `node scripts/deploy.mjs ... --target compose ... --apply`
- `node scripts/restart.mjs --target compose`
- `docker compose -f docker-compose.yml up -d --build`
- `docker compose -f docker-compose.yml down`

仅在明确需要清空数据库并重新初始化时执行 `docker compose -f docker-compose.yml down -v`。如需复用早期未固定 project name 的旧部署，运行 helper 脚本时传入 `--project-name <old-project>`，或设置 `WAGGLE_COMPOSE_PROJECT_NAME=<old-project>`。直接运行 Compose 时，使用 `docker compose --project-name <old-project> -f docker-compose.yml ...`，或设置 `COMPOSE_PROJECT_NAME=<old-project>`。

## 配置

使用 Compose 时复制 `.env.example` 为 `.env`。本机进程运行时，可在 shell 中导出同名变量。

常用变量：

| 变量 | 用途 | 典型值 |
| --- | --- | --- |
| `WAGGLE_DEPLOYMENT_ENV` | 部署环境 | `development` 或 `release` |
| `WAGGLE_PROFILE` | 运行 profile | `desktop-local`、`developer-lite` 或 `server` |
| `WAGGLE_HTTP_HOST` | 本机进程监听地址 | 桌面用 `127.0.0.1`，容器用 `0.0.0.0` |
| `WAGGLE_HTTP_PORT` | Control Plane 宿主端口 | `8787` |
| `WAGGLE_STORAGE_DRIVER` | 存储驱动 | `sqlite` 或 `postgres` |
| `WAGGLE_SQLITE_FILE` | SQLite 文件路径 | `.waggle/state/desktop/waggle.sqlite` |
| `WAGGLE_DATABASE_URL` | PostgreSQL URL | Compose 内部为 `postgresql://waggle:waggle@postgres:5432/waggle` |
| `WAGGLE_COMPOSE_PROJECT_NAME` | 可选 Compose project 覆盖 | 默认 `crewbeelab-waggle`；仅在复用旧 project 数据时改为旧 project name |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Compose PostgreSQL 配置 | 按部署设置 |
| `WAGGLE_POSTGRES_PORT` | PostgreSQL 宿主端口 | `5432` |

LLM provider 变量见 [model-configuration.zh-CN.md](./model-configuration.zh-CN.md)。

## 构建与打包

本节只适用于“从源码构建安装包”。如果你已经在使用解压后的安装包，请跳到对应部署路径。

发布包前运行 release gate：

```bash
corepack pnpm check
```

用途：执行 diagnostics、tests、typecheck 和 build，确认源码、契约、类型和构建产物处于可发布状态。

打包命令写入 `dist/packages/`：

```bash
corepack pnpm package:dev
corepack pnpm package:release
```

命令说明：

| 命令 | 用途 | 适用场景 |
| --- | --- | --- |
| `corepack pnpm check` | 运行完整发布前检查：diagnostics、tests、typecheck、build。 | 发布 release 包或上线前。 |
| `corepack pnpm package:dev` | 运行 build，生成 development 安装包。 | 开发验证、Advanced Local development。 |
| `corepack pnpm package:release` | 运行完整 `check`，生成 release 安装包。 | 正式安装包、生产部署。 |

预期输出：

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

每个包包含编译后的 app/package 输出、`config/`、`docs/` 下的安装包用户 / 运维文档、`examples/`、`scripts/`、`.env.example`、`Dockerfile`、`.dockerignore`、`docker-compose.yml`、`PACKAGE-QUICKSTART.zh-CN.md` 和 `release-manifest.json`。安装包不包含源码仓库的完整 `docs/` 树。

## 使用已构建安装包

拿到 `.tgz` 包后，解压并进入包目录：

```bash
tar -xzf waggle-0.7.0-release.tgz
cd waggle-0.7.0-release
node scripts/install.mjs --production
```

命令说明：

| 命令 | 用途 |
| --- | --- |
| `tar -xzf ...` | 解压安装包，生成可运行的包目录。 |
| `cd waggle-...` | 进入包目录；后续脚本都从这里执行。 |
| `node scripts/install.mjs --production` | 安装运行所需依赖，使用 lockfile，默认不重新构建源码。 |

从包目录启动 Desktop Local 或 Compose 部署时，不需要再执行 `corepack pnpm package:*`。

## 路径 A：Desktop Local + SQLite

用于 Windows / 本地桌面零外部服务使用。未来 macOS 本地包也应沿用 SQLite 优先形态。

PowerShell：

```powershell
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8787
```

适用场景：源码目录中的 development 本机运行。

| 命令 | 用途 |
| --- | --- |
| `corepack pnpm build:ts` | 编译 TypeScript，生成 `apps/*/dist` 和 `packages/*/dist`，使 `start.mjs` 能找到 `apps/control-plane/dist/main.js`。 |
| `node scripts/deploy-smoke.mjs ... --database sqlite` | 创建 Control Plane 服务，连接并迁移 SQLite，完成健康检查后退出；用于部署前验证。 |
| `node scripts/start.mjs ... --database sqlite ...` | 以前台进程启动 Control Plane；SQLite 文件放在 `--sqlite-file` 指定路径；API 监听 `--host/--port`。 |

Bash：

```bash
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8787
```

停止：`Ctrl+C`。重启方式：再次运行同一个 `start.mjs` 命令，或运行：

```bash
node scripts/restart.mjs --target local --environment development --profile desktop-local --database sqlite --host 127.0.0.1 --port 8787
```

注意：`restart.mjs --target local` 不会终止另一个正在运行的前台进程。本机进程模式下，使用 `Ctrl+C` 停止旧进程后重新启动。

已构建 release 包中的 Desktop Local 启动示例：

```bash
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite --host 127.0.0.1 --port 8787
```

## 路径 B：Advanced Local + Docker Compose + PostgreSQL

用于需要 PostgreSQL 与 Docker Compose 的本机 / 私有机器。它同时支持开发验证和正式小规模 / 本机生产。

### Windows 主机已有 development 安装

Windows 标准开发安装由 Docker Desktop、Compose project `crewbeelab-waggle`、PostgreSQL 和 Control Plane 组成。Docker Desktop 停止时，`8787` 不会监听，Docker 命令也无法检查容器，但容器、镜像和 named volume 仍可能已经安装。Docker Desktop 启动后，`restart: unless-stopped` 可能自动恢复上次构建的容器。

需要“从本机最新代码启动完整服务”时，使用以下 PowerShell 流程：

```powershell
cd E:\1-CrewBeeLab\Waggle\waggle
corepack pnpm package:dev

# 启动 Docker Desktop，并等待以下命令成功。
docker info

cd E:\1-CrewBeeLab\Waggle\waggle\dist\packages\waggle-0.7.0-development
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply

docker compose -f docker-compose.yml ps
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/compatibility
```

三个阶段含义不同：`package:dev` 确保安装包包含当前源码；启动 Docker Desktop 让已安装的 Compose runtime 可用；`deploy.mjs --apply` 重建镜像并启动或更新 PostgreSQL 与 Control Plane 完整服务。如果 `package:dev` 成功但镜像构建失败，旧容器可能仍然健康，但“最新代码启动”尚未完成。

Docker 启动后，可用以下命令识别本机既有安装：

```powershell
docker compose ls --all
docker ps -a --filter "label=com.docker.compose.project=crewbeelab-waggle"
```

只有明确要求“不重建、仅恢复”时，才使用 `docker compose up -d` 或 `restart.mjs --target compose --no-build`。Docker Desktop 启动后的容器自动恢复同样使用旧镜像，不能证明运行服务包含当前源码。

Development 模式：

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

命令说明：

| 命令 | 用途 |
| --- | --- |
| `corepack pnpm package:dev` | 从源码构建 development 安装包；同时确保 Docker build context 中有编译产物和部署文件。 |
| `node scripts/deploy-smoke.mjs ... --database postgres` | 使用 PostgreSQL driver 做启动 / 迁移 / 健康验证。若直连本机 PostgreSQL，需要设置 `WAGGLE_DATABASE_URL`。 |
| `node scripts/deploy.mjs ... --dry-run` | 打印将要执行的 Compose 部署命令，不启动容器；用于确认 environment、profile、database 参数。 |
| `node scripts/deploy.mjs ... --apply` | 使用 Compose project `crewbeelab-waggle` 构建镜像并启动 PostgreSQL 与 Control Plane。 |

Release / 生产模式：

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

release / 生产模式与 development 模式的主要区别：`package:release` 运行完整 `check`；运行时组合为 `release + server + postgres`，适合本机 / 私有 / 小规模生产。

等价直接命令：

```bash
docker compose -f docker-compose.yml up -d --build
```

直接 `docker compose` 会绕过 `deploy.mjs` 的参数检查；Compose 文件仍固定 project `crewbeelab-waggle`。适合 `.env` 与 Compose 文件已完成审核的运维场景。

不重新构建，仅确保服务运行：

```bash
node scripts/restart.mjs --target compose --no-build
```

`restart.mjs --target compose --no-build` 使用 Compose project `crewbeelab-waggle` 运行，不重新构建镜像，仅确保服务按当前 Compose 配置运行。

## 路径 C：Server Single Node + Docker Compose + PostgreSQL

用于 Linux 服务器或云 VM。该路径可作为外部产品后端接入的服务端 Waggle Control Plane。产品后端仍拥有业务数据和最终业务写入；Waggle 负责 Agent 运行治理、Tool Proxy、RunPermissionBoundary、trace/audit 和确认流程。

准备 `.env` 中的 release/server/PostgreSQL 值和部署 secret 后运行：

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

命令说明：

| 命令 | 用途 |
| --- | --- |
| `corepack pnpm package:release` | 从源码构建正式 release 包；运行完整 `check`。已有 release 包时可跳过。 |
| `node scripts/deploy-smoke.mjs --environment release --profile server --database postgres` | 验证 release/server/PostgreSQL 配置能完成服务初始化、数据库迁移和健康检查。 |
| `node scripts/deploy.mjs ... --dry-run` | 打印生产部署计划，不修改目标服务。 |
| `node scripts/deploy.mjs ... --apply` | 应用 Compose 部署，构建镜像并启动 / 更新服务。 |

如果使用已构建包，解压后在包目录执行同样的 `deploy.mjs` 命令。

如需 TLS、公开域名或集中访问日志，在 Control Plane 前放置 Nginx、Caddy 或组织标准反向代理，并尽量不直接暴露容器端口。

## 访问与健康检查

Control Plane 默认端口 `8787`；Compose PostgreSQL 默认宿主端口 `5432`。

PowerShell：

```powershell
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/system/storage
```

Bash：

```bash
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/system/storage
```

存储响应应显示预期 profile、driver、migration version、health，并且 `hidesSecrets: true`。

命令说明：

| 命令 | 用途 |
| --- | --- |
| `Invoke-RestMethod .../health` / `curl .../health` | 检查 Control Plane 是否存活，以及存储健康状态。 |
| `Invoke-RestMethod .../doctor` / `curl .../doctor` | 查看兼容性、runtime、storage 和配置诊断信息。 |
| `Invoke-RestMethod .../system/storage` / `curl .../system/storage` | 查看当前 storage profile、driver、capabilities、migration 和 secret 隐藏状态。 |

## 运维

Compose 状态与日志：

```bash
docker compose -f docker-compose.yml ps
docker compose -f docker-compose.yml logs control-plane
docker compose -f docker-compose.yml logs postgres
```

命令说明：

| 命令 | 用途 |
| --- | --- |
| `docker compose -f docker-compose.yml ps` | 查看 Compose 服务是否运行、端口映射和健康状态。 |
| `docker compose -f docker-compose.yml logs control-plane` | 查看 Control Plane 启动、配置和运行日志。 |
| `docker compose -f docker-compose.yml logs postgres` | 查看 PostgreSQL 初始化、健康检查和连接问题日志。 |

停止服务：

```bash
docker compose -f docker-compose.yml down
```

结果：停止并移除 Compose 容器和网络，保留 PostgreSQL named volume 数据。

仅在需要删除 PostgreSQL 数据时执行：

```bash
docker compose -f docker-compose.yml down -v
```

结果：删除 project `crewbeelab-waggle` 下的 Compose volume 和本地 PostgreSQL 数据。仅用于明确需要清空数据库的场景。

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
| Compose deploy 仅打印计划 | 传入 `--apply`；dry-run 是默认安全行为。 |
| Docker Compose 无法启动 | 确认 Docker 正在运行且 `docker compose version` 可用。 |
| PostgreSQL 不健康 | 检查 `docker compose logs postgres`、凭据、端口冲突和 volume 状态。 |
| Control Plane 无法连接 PostgreSQL | Compose 内部 `WAGGLE_DATABASE_URL` 应指向 `postgres:5432`。 |
| 宿主端口不可用 | 修改 `WAGGLE_HTTP_PORT` 或 `WAGGLE_POSTGRES_PORT`。 |
| Health endpoint 不可达 | 确认进程 / 容器正在运行且端口已暴露。 |
| 模型认证失败 | 见 [model-configuration.zh-CN.md](./model-configuration.zh-CN.md)。 |
