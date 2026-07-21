# Waggle 安装包快速手册

本文面向从 `dist/packages/waggle-<version>-<channel>.tgz` 解压出来的安装包。

> 当前安装包是构建时源码的快照。若从 `E:\1-CrewBeeLab\Waggle\waggle` 源码工作区启动本机 Waggle，默认方式不是直接复用这个目录，而是先在源码根目录运行 `corepack pnpm package:dev` 生成最新 development package，再从新包执行 `development + developer-lite + postgres` Compose 部署。包内运行 `docker compose ... --build` 只会重建当前包中的代码，不能获取更新后的源码。

## Windows 源码工作区默认启动

未指定其他模式的“启动本机 Waggle”固定表示 Docker Desktop + Docker Compose + PostgreSQL 完整服务，并且每次启动都刷新当前源码：

```powershell
cd E:\1-CrewBeeLab\Waggle\waggle
corepack pnpm package:dev

# 启动 Docker Desktop（如尚未启动），等待 docker info 成功。
docker info

cd dist\packages\waggle-0.7.0-development
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

部署后检查 Compose，以及 `/waggle/v1/health`、`/waggle/v1/doctor`、`/waggle/v1/compatibility`。只有明确要求“仅恢复已有容器”或“不重建”时，才使用 `docker compose up -d` 或 `restart.mjs --target compose --no-build`；这些命令不能证明运行的是最新源码。

## 包内主要内容

- `Dockerfile`：Control Plane 容器镜像构建文件。
- `docker-compose.yml`：Advanced Local / Server Single Node 的 PostgreSQL 部署编排。
- `.env.example`：环境变量配置模板。
- `scripts/install.mjs`：安装依赖。
- `scripts/start.mjs`：启动本机 Control Plane 进程。
- `scripts/restart.mjs`：重启/刷新本机或 Docker Compose 部署。
- `scripts/deploy.mjs`：生成或执行 local / compose 部署。
- `docs/README.zh-CN.md`：安装包用户与运维手册，覆盖服务、配置、端口、安装、启动、关闭、重启、健康检查。
- `docs/waggle-integration-manual.zh-CN.md`：Waggle Desktop、Honeydo 与其他外部产品通过 `@crewbeelab/waggle-sdk` 接入 Waggle 的接入手册。

## 服务与端口

| 服务 | 默认端口 | 说明 |
| --- | ---: | --- |
| Waggle Control Plane HTTP API | `8787` | 健康检查、Doctor、项目/运行/证据 API。可用 `WAGGLE_HTTP_PORT` 修改。 |
| PostgreSQL | `5432` | Compose 部署使用，保存 Waggle runtime/governance 元数据。可用 `WAGGLE_POSTGRES_PORT` 修改宿主机端口。 |

Compose project name 固定为 `crewbeelab-waggle`。不同版本安装包、不同解压目录执行部署时，默认复用同一组容器与 PostgreSQL named volume，不再依赖目录名。

当前 P0 包不暴露普通用户图形界面；访问方式是 HTTP API。

## 关键配置

复制模板后按需修改：

```bash
cp .env.example .env
```

常用变量：

- `WAGGLE_DEPLOYMENT_ENV`：`development` 或 `release`。
- `WAGGLE_PROFILE`：本机开发通常为 `developer-lite`，服务器通常为 `server`。
- `WAGGLE_STORAGE_DRIVER`：`sqlite` 或 `postgres`。
- `WAGGLE_HTTP_PORT`：Control Plane 对外端口，默认 `8787`。
- `WAGGLE_SQLITE_FILE`：SQLite 文件路径，默认 `.waggle/state/development/waggle.sqlite`。
- `WAGGLE_DATABASE_URL`：PostgreSQL 连接串；本机直连示例为 `postgresql://waggle:waggle@localhost:5432/waggle`。
- `WAGGLE_COMPOSE_PROJECT_NAME`：可选 Compose project 覆盖；默认 `crewbeelab-waggle`，仅在复用旧 project 数据时改为旧 project name。
- `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` / `WAGGLE_POSTGRES_PORT`：Compose PostgreSQL 配置。
- `WAGGLE_MODEL_PROVIDER_ID` / `WAGGLE_MODEL_ID` / `WAGGLE_MODEL_BASE_URL` / `WAGGLE_MODEL_CREDENTIAL_ENV`：模型网关配置。
- `ZAI_API_KEY`：示例模型提供方密钥变量；生产环境应改为安全密钥注入，不要提交真实密钥。

CLI / Desktop Direct Mode 也支持配置文件方式，完整说明会随安装包复制到 `docs/model-configuration.zh-CN.md`：

| 层级 | 路径 | 说明 |
| --- | --- | --- |
| 用户全局配置 | `~/.config/waggle/config.json` | 用户级默认 provider / model / baseURL，可保存 env 或 `{waggle_auth:<provider>}` 引用。 |
| 项目共享配置 | `<project>/waggle.json` | 项目共享默认模型配置；只写 provider/model/baseURL/env 引用，不写原始 key。 |
| 项目配置 | `<project>/.waggle/config.json` | 项目局部 Waggle 配置。 |
| 项目本机覆盖 | `<project>/.waggle/local.json` | 当前机器覆盖配置，不应提交。 |
| 本机 auth fallback | `~/.local/share/waggle/auth.json` | CLI / Desktop 内部凭据文件，由 `waggle connect --api-key-file` 或 `--api-key-stdin` 写入；不要手工编辑或提交。 |

推荐通过 `waggle connect <provider> --env <API_KEY_ENV>`、`--api-key-file` 或 `--api-key-stdin` 配置模型凭据。不要把原始模型 key 写入 `waggle.json`、`.waggle/config.json`、`.waggle/local.json`、仓库、文档或普通 DB。

## 安装

解压安装包：

```bash
tar -xzf waggle-0.7.0-development.tgz
cd waggle-0.7.0-development
```

安装 Node 依赖：

```bash
corepack pnpm install --frozen-lockfile --prod
```

或直接运行脚本：

```bash
node scripts/install.mjs --production
```

也可以通过 npm/pnpm 脚本运行：

```bash
corepack pnpm run setup -- --production
```

要求：Node.js `>=24`；Compose 部署还需要 Docker Desktop 或 Docker Engine + Docker Compose。

命令说明：

| 命令 | 用途 |
| --- | --- |
| `tar -xzf ...` | 解压安装包。 |
| `cd waggle-...` | 进入解压后的包目录；后续命令都在这里执行。 |
| `corepack pnpm install --frozen-lockfile --prod` | 按 lockfile 安装生产依赖。 |
| `node scripts/install.mjs --production` | 等价安装入口，内部调用 pnpm install。 |

## 启动：Desktop Local / SQLite

适合 Windows 本机快速试用，不需要 PostgreSQL：

```bash
node scripts/start.mjs --environment development --profile developer-lite --database sqlite --host 127.0.0.1 --port 8787
```

用途：以前台进程启动 Control Plane，使用 SQLite 存储，监听 `127.0.0.1:8787`。停止方式：在该终端按 `Ctrl+C`。

停止：在前台窗口按 `Ctrl+C`。

重启：先 `Ctrl+C` 停止，再运行：

```bash
node scripts/restart.mjs --target local --environment development --profile developer-lite --database sqlite --host 127.0.0.1 --port 8787
```

注意：`restart.mjs --target local` 不会终止已有前台进程；如已有进程运行，先用 `Ctrl+C` 停止。

## 启动：Advanced Local / Server Single Node / PostgreSQL

适合 Docker Compose + PostgreSQL：

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --project-name crewbeelab-waggle --apply
```

用途：应用 Docker Compose 部署，构建 Control Plane 镜像，启动或更新 PostgreSQL 与 Control Plane 容器。

升级 / 重新部署 / 重启默认保留数据库数据。若需要复用早期未固定 project name 的旧部署，helper 脚本传入 `--project-name <old-project>` 或设置 `WAGGLE_COMPOSE_PROJECT_NAME=<old-project>`；直接运行 Compose 时使用 `docker compose --project-name <old-project> -f docker-compose.yml ...` 或设置 `COMPOSE_PROJECT_NAME=<old-project>`。

或直接使用 Docker Compose：

```bash
docker compose -f docker-compose.yml up -d --build
```

用途：直接调用 Docker Compose 启动服务，适用于 `.env` 和 Compose 文件已完成审核的场景。

重启/刷新部署：

```bash
node scripts/restart.mjs --target compose
```

用途：执行 Compose `up -d --build`，刷新镜像和服务。

不重新构建镜像，仅确保服务运行：

```bash
node scripts/restart.mjs --target compose --no-build
```

用途：执行 Compose `up -d`，不重新构建镜像。

查看状态与日志：

```bash
docker compose -f docker-compose.yml ps
docker compose -f docker-compose.yml logs -f control-plane
docker compose -f docker-compose.yml logs -f postgres
```

停止服务：

```bash
docker compose -f docker-compose.yml down
```

删除数据库 volume（会删除本地 PostgreSQL 数据）：

```bash
docker compose -f docker-compose.yml down -v
```

仅在明确需要清空数据库并重新初始化时执行 `down -v`。

## 访问与健康检查

PowerShell：

```powershell
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/health
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/doctor
Invoke-RestMethod http://127.0.0.1:8787/waggle/v1/system/storage
```

curl：

```bash
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/system/storage
```

健康结果应显示 `status: ok`，并在 PostgreSQL 部署下显示 `driver: postgres`。
