# CI/CD 手册

本手册说明 Waggle 当前 CI/CD、打包产物、部署计划和验证矩阵。当前部署决策是：

- SQLite Desktop Local 用于零外部依赖的本机使用。
- Docker Compose + PostgreSQL 用于 Advanced Local 和 Server Single Node。
- Kubernetes / k3s 暂时不作为当前默认流水线的一部分。

## 前置条件

- Node.js `>=24.0.0`
- 已启用 Corepack
- 通过 `corepack` 使用 pnpm `11.1.2`
- GitHub Actions CI workflow 使用 Ubuntu runner
- 测试 `postgres` 存储驱动时使用 PostgreSQL 16
- 应用 Advanced Local 或 Server Single Node 部署时需要 Docker Compose

本地设置：

```bash
corepack enable
corepack prepare pnpm@11.1.2 --activate
corepack pnpm setup
```

## 打包前必需的本地检查

```bash
corepack pnpm diagnostics
corepack pnpm test
corepack pnpm typecheck
corepack pnpm build
corepack pnpm check
```

`check` 会运行 diagnostics、tests、typecheck 和 build。除非有意运行更窄的内循环命令，否则应将它作为 release gate。

## 验证矩阵

| 路径 | CI 验证 | 部署验证 |
| --- | --- | --- |
| SQLite Desktop Local | `deploy-smoke --database sqlite` | 启动本机 Node 进程并访问 health endpoints |
| PostgreSQL Advanced Local | PostgreSQL service container smoke | `deploy.mjs --target compose --database postgres --dry-run` |
| PostgreSQL Server Single Node | Release PostgreSQL smoke | release workflow 做 Compose dry-run；目标主机上手动 apply |

## 开发工作流

开发 CI 面向快速反馈。

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database sqlite
node scripts/deploy.mjs --environment development --target local --database sqlite --dry-run
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
```

GitHub workflow：

- 文件：`.github/workflows/development.yml`
- 触发：推送到 `main`、面向 `main` 的 pull request、手动触发
- Jobs：
  - `dev-sqlite`：安装、构建 development 包、SQLite smoke、本地部署计划
  - `dev-postgres`：PostgreSQL service container、TypeScript 构建、PostgreSQL smoke、Docker Compose 部署计划

## 发布工作流

Release CI 是针对 tag 或手动触发 release 的打包与部署计划 gate。

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile server --database sqlite
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
```

GitHub workflow：

- 文件：`.github/workflows/release.yml`
- 触发：`v*` tag 与手动触发
- 从 tag 运行时验证 tag / version 对齐
- 运行 `corepack pnpm check`
- 使用 SQLite 和 PostgreSQL 对 release 启动做 smoke test
- 打包 release bundle
- 打印 Docker Compose release 部署计划
- 将 `dist/packages/` 上传为 workflow artifact

## 打包产物

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

`scripts/package.mjs` 包含：

- 根目录 `package.json`、lockfile、workspace / tsconfig 文件、`README.md`、`.env.example`
- `Dockerfile`、`.dockerignore` 和 `docker-compose.yml`
- `config/`
- `docs/`
- `scripts/`
- `dist/waggle.manifest.json`
- Control Plane、Runner、CLI、Dev Console、protocol、core 和 runtime-pi packages 的编译后 `dist` 输出
- `release-manifest.json`

## Desktop 包路径

Desktop 风格使用 `desktop-local` profile 和 SQLite。

开发 Desktop 包：

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile desktop-local --database sqlite
node scripts/start.mjs --environment development --profile desktop-local --database sqlite --sqlite-file .waggle/state/desktop/waggle.sqlite
```

Release Desktop 包：

```bash
corepack pnpm package:release
node scripts/deploy-smoke.mjs --environment release --profile desktop-local --database sqlite
node scripts/start.mjs --environment release --profile desktop-local --database sqlite --sqlite-file .waggle/state/release-desktop/waggle.sqlite
```

## PostgreSQL Advanced Local 包路径

Advanced Local 使用共用 Compose 文件，用于开发过程中的快速 server-like 验证。

```bash
corepack pnpm package:dev
node scripts/deploy-smoke.mjs --environment development --profile developer-lite --database postgres
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --dry-run
```

只有在 Docker Compose 可用且确实要启动容器时才本地 apply：

```bash
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

## Server Single Node release 路径

服务器部署使用 release 包，并通过 Docker Compose 使用 PostgreSQL。适用于云 VM、内网服务器，或外部产品后端接入的服务端 Waggle Control Plane。

```bash
corepack pnpm package:release
export WAGGLE_DATABASE_URL=postgresql://waggle:<password>@postgres:5432/waggle
node scripts/deploy-smoke.mjs --environment release --profile server --database postgres
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --dry-run
```

只有在检查 host context、image、环境变量、数据库 volume / backup 和暴露端口后才应用：

```bash
node scripts/deploy.mjs --environment release --target compose --profile server --database postgres --apply
```

## Release checklist

1. 确认 `package.json` version 已最终确定。
2. 在本地或通过 CI 运行 `corepack pnpm check`。
3. 验证 SQLite 和 PostgreSQL smoke tests。
4. 构建 release 包。
5. 检查 `dist/packages/waggle-<version>-release/release-manifest.json`。
6. 验证 Docker Compose environment、image tag、Postgres volume 和数据库备份。
7. 运行 dry-run 部署计划。
8. 只有在获得明确批准后才应用部署。

## SDK 发布边界

Public SDK 从 sibling `waggle-sdk` 仓库发布。Waggle Control Plane 打包不会发布 `@crewbeelab/waggle-sdk`；SDK 发布由 `waggle-sdk/.github/workflows/publish.yml` 处理。
