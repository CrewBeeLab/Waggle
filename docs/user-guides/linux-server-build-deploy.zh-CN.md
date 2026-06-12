# Linux 服务器 Docker Compose 构建与部署手册

本手册面向需要在单台 Linux 服务器或云 VM 上构建、打包和部署 Waggle 的技术运维用户。服务器路径使用 Docker Compose + PostgreSQL；Kubernetes / k3s 暂时不属于当前默认部署形态。

## 推荐服务器形态

| 组件 | 建议 |
| --- | --- |
| OS | Linux 服务器或 VM |
| Container runtime | Docker Engine + Docker Compose plugin |
| Environment | `release` |
| Profile | `server` |
| Database | 通过共用 Compose 文件启动 PostgreSQL |
| 部署目标 | Docker Compose 单节点服务 |

Desktop / 本地普通用户应使用 SQLite 路径。Advanced Local 和 Server Single Node 共用 `Dockerfile` 与 `docker-compose.yml`，区别仅在环境变量、镜像 tag、端口、可选反向代理和备份策略。

## 1. 准备服务器

按组织标准安装 Docker Engine 与 Compose plugin，并验证：

```bash
docker --version
docker compose version
```

克隆仓库或解压 release 包：

```bash
git clone <waggle-repo-url> waggle
cd waggle
```

## 2. 配置环境

创建服务器 `.env` 文件。以下值仅为示例；真实凭据应来自部署 secret 或组织密钥管理流程。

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

Compose 文件会为服务器路径设置 `WAGGLE_STORAGE_DRIVER=postgres`。Docker Compose server 路径不要使用 SQLite。

## 3. 构建与验证

如果服务器上有源码，部署前运行 release gate：

```bash
corepack pnpm check
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
```

如果服务器只接收已经构建好的包，至少要在切换流量前使用目标环境运行 PostgreSQL smoke test。

## 4. 生成部署计划

`deploy:release` 默认是安全模式，只打印 Compose 命令，不启动容器：

```bash
corepack pnpm deploy:release
```

等价显式命令：

```bash
node scripts/deploy.mjs \
  --environment release \
  --target compose \
  --profile server \
  --database postgres \
  --dry-run
```

## 5. 应用部署

确认环境变量、镜像 tag、暴露端口和数据库备份策略后：

```bash
node scripts/deploy.mjs \
  --environment release \
  --target compose \
  --profile server \
  --database postgres \
  --apply
```

该脚本会执行：

```text
docker compose -f docker-compose.yml up -d --build
```

## 6. 运维检查

检查容器和日志：

```bash
docker compose ps
docker compose logs control-plane
docker compose logs postgres
```

检查健康状态：

```bash
curl http://localhost:8080/waggle/v1/health
curl http://localhost:8080/waggle/v1/doctor
curl http://localhost:8080/waggle/v1/system/storage
```

存储响应应报告 profile 为 `server`、driver 为 `postgres`，且迁移状态健康。

## 7. 可选反向代理

如果需要 TLS、公开域名或集中访问日志，可以在 `control-plane` 前放置 Nginx、Caddy 或组织标准反向代理。建议尽量不要直接暴露容器内部端口。

## 8. 外部产品接入边界

Server Single Node 可以作为云端 Waggle Control Plane，供外部产品后端接入。外部产品仍然拥有业务数据和最终业务写入；Waggle 负责 Agent 运行治理、Tool Proxy、RunPermissionBoundary、trace/audit 和确认流程。

## 9. 备份、升级与回滚

Compose 文件使用 `waggle-postgres-data` named volume 持久化 PostgreSQL 数据。升级前：

1. 构建并验证新的 release 包。
2. 使用组织标准 `pg_dump` 或托管备份流程备份 PostgreSQL。
3. 在 staging 或目标数据库上运行 PostgreSQL deploy smoke。
4. 应用 Compose 部署。
5. 验证 `/waggle/v1/health`、`/waggle/v1/doctor` 和 `/waggle/v1/system/storage`。

如果 migration 边界不向后兼容，回滚需要同时恢复旧镜像 / 旧包和对应数据库备份。

## 10. 故障排查

| 现象 | 检查项 |
| --- | --- |
| Compose deploy 只打印计划 | 未传 `--apply` 时这是预期行为。 |
| PostgreSQL 不健康 | 查看 `docker compose logs postgres`、凭据和 volume 状态。 |
| Control Plane 无法连接数据库 | 确认 Compose 内部 `WAGGLE_DATABASE_URL` 指向 `postgres:5432`。 |
| 主机端口不可用 | 在 `.env` 中调整 `WAGGLE_HTTP_PORT` 或 `WAGGLE_POSTGRES_PORT`。 |
| 模型 provider 认证失败 | 确认 `WAGGLE_MODEL_CREDENTIAL_ENV` 指向包含真实 key 的环境变量。 |
