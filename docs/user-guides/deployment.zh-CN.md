# Waggle 部署概览

本文是 Waggle 构建、打包、安装和部署决策的顶层入口。当前 Waggle 收敛为三条部署路径：

1. **Desktop Local**：本机进程 + SQLite。
2. **Advanced Local**：开发者本机 Docker Compose + PostgreSQL。
3. **Server Single Node**：Linux 服务器 / 云 VM Docker Compose + PostgreSQL。

Kubernetes / k3s 暂时不作为当前默认部署方案。

## 部署路径

| 路径 | 目标用户 | 运行形态 | 数据库 | 主要命令 |
| --- | --- | --- | --- | --- |
| Desktop Local | Windows 桌面用户；未来兼容 macOS 本地用户 | 本机 Node 进程 | SQLite | `node scripts/start.mjs --profile desktop-local --database sqlite` |
| Advanced Local | 开发者 / 集成工程师 | Docker Compose | PostgreSQL | `node scripts/deploy.mjs --target compose --database postgres --apply` |
| Server Single Node | 云服务器 / 内网服务器 / 外部产品接入的运维人员 | Docker Compose | PostgreSQL | `corepack pnpm deploy:release` 后显式 Compose apply |

Advanced Local 和 Server Single Node 共用同一套 `Dockerfile` 与 `docker-compose.yml`。二者区别主要在 `.env`、镜像 tag、端口、是否放到反向代理后面，以及备份策略。

## 按角色阅读

- CI/CD、打包与 release gate：[CI/CD 手册](./cicd.zh-CN.md)
- Windows SQLite Desktop 与 Windows PostgreSQL 快速验证：[Windows Desktop 构建与部署手册](./windows-desktop-build-deploy.zh-CN.md)
- Linux 服务器 Docker Compose 部署：[Linux 服务器 Docker Compose 构建与部署手册](./linux-server-build-deploy.zh-CN.md)
- LLM provider / model / API key 配置：[LLM 模型配置](./model-configuration.zh-CN.md)
- 存储架构与能力等级：[Storage Profile Architecture](../development/storage-profile-architecture.md)

## Desktop Local：SQLite

Desktop Local 是 Windows 本地使用以及未来 macOS 本地使用的默认轻量路径。

```powershell
corepack pnpm setup
corepack pnpm build:ts
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle\state\desktop\waggle.sqlite --host 127.0.0.1 --port 8080
```

当目标是零外部服务、单机本地状态、低安装门槛时，使用此路径。

## Advanced Local：Docker Compose + PostgreSQL

Advanced Local 面向需要在本机快速模拟服务端形态的开发者，Windows 上通常依赖 Docker Desktop。

```powershell
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

这不是默认 Desktop 路径，而是用于开发过程中快速验证 PostgreSQL、provider integration 和 server-like 部署行为。

## Server Single Node：Docker Compose + PostgreSQL

Server Single Node 面向 Linux 服务器或云 VM，用于对外提供 Waggle Control Plane 服务，或供外部产品后端接入。

```bash
corepack pnpm check
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
```

只有在确认环境变量、镜像 tag、暴露端口和 PostgreSQL 备份策略后才 apply：

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

## 存储选择

SQLite 是 Desktop / 本地嵌入式选项：

```bash
WAGGLE_PROFILE=desktop-local
WAGGLE_STORAGE_DRIVER=sqlite
WAGGLE_SQLITE_FILE=.waggle/state/desktop/waggle.sqlite
```

PostgreSQL 是 Compose server 选项：

```bash
WAGGLE_PROFILE=server
WAGGLE_STORAGE_DRIVER=postgres
WAGGLE_DATABASE_URL=postgresql://waggle:waggle@postgres:5432/waggle
```

## 打包输出

打包命令会写入 `dist/packages/`：

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

每个包包含编译后的 app / package `dist` 目录、`config/`、Docker 部署文件、`docs/`、`scripts/`、`.env.example` 和 release 元数据。

## 运行时脚本

| 脚本 | 用途 |
| --- | --- |
| `scripts/start.mjs` | 使用显式 environment / profile / database 以本机进程启动 Control Plane。 |
| `scripts/deploy-smoke.mjs` | 创建服务、迁移存储、检查健康状态，然后退出。 |
| `scripts/package.mjs` | 创建 development 或 release 打包产物。 |
| `scripts/deploy.mjs` | 生成或应用本地进程 / Docker Compose 部署计划。 |

## 健康检查

启动后验证：

```bash
curl http://localhost:8080/waggle/v1/health
curl http://localhost:8080/waggle/v1/doctor
curl http://localhost:8080/waggle/v1/system/storage
```

存储响应会报告 profile、driver、迁移 / 健康数据，以及 secret 是否已隐藏。
