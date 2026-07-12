# CI/CD、检查与发布 Gate

本文覆盖 CI workflow、必需检查、打包产物和 release gate。各环境执行命令见 [build-deploy-operate.zh-CN.md](./build-deploy-operate.zh-CN.md)。

## 当前发布形态

- Desktop Local：SQLite，本机 Node 进程。
- Advanced Local 与 Server Single Node：Docker Compose + PostgreSQL。
- Kubernetes / k3s / Helm 不属于当前默认流水线。

## 必需本地 gate

发布包或应用 release 部署前运行：

```bash
corepack pnpm check
```

`check` 会运行：

```bash
corepack pnpm diagnostics
corepack pnpm test
corepack pnpm typecheck
corepack pnpm build
```

更窄的命令仅用于开发内循环。

## 开发启动规则

开发期间，每次启动 dev-postgres / Docker Compose 都必须先从当前源码刷新运行产物：

```bash
corepack pnpm package:dev
node scripts/deploy.mjs --environment development --target compose --profile developer-lite --database postgres --apply
```

在 Windows 开发主机已有 Waggle 部署时，未特别限定的“启动 Waggle”表示完成以下完整刷新与启动流程：

1. 在 Waggle 源码根目录运行 `corepack pnpm package:dev`，生成包含当前代码的 `dist/packages/waggle-<version>-development/`。
2. 启动 Docker Desktop，并等待 `docker info` 成功。daemon 停止不代表容器、镜像或 volume 未安装。
3. 进入刚构建的 development 包目录，应用 `development + developer-lite + postgres` Compose 部署；该步骤重建镜像并启动 PostgreSQL 与 Control Plane。
4. 验证 Compose 状态、`/health`、`/doctor`、`/compatibility`。涉及 tool、SSE 或 agent loop 时，还要验证真实 run、events 与 evidence。

不要假设正在运行的旧容器包含最新源码。`docker compose up -d` 或 `restart.mjs --target compose --no-build` 只恢复既有镜像，不能满足“从最新代码启动”的开发要求。

## CI workflow

| Workflow | 文件 | 触发 | 用途 |
| --- | --- | --- | --- |
| Development | `.github/workflows/development.yml` | push/PR 到 `main`，手动触发 | 构建 development 包，运行 SQLite/PostgreSQL smoke，打印 local/Compose 部署计划。 |
| Release | `.github/workflows/release.yml` | `v*` tag，手动触发 | 验证 tag/version，运行 `check`，smoke-test release 启动，构建 release 包，打印 Compose 部署计划，上传 `dist/packages/`。 |
| CI | `.github/workflows/ci.yml` | 仓库 CI 触发 | 基础仓库检查。 |

## 验证矩阵

| 范围 | 验证 |
| --- | --- |
| 源码完整性 | `diagnostics`、TypeScript build、build manifest verification |
| 单测 / 契约行为 | 通过 `corepack pnpm test` 执行 `node --test` |
| 类型安全 | `corepack pnpm typecheck` |
| SQLite 启动 | `scripts/deploy-smoke.mjs --database sqlite` |
| PostgreSQL 启动 | PostgreSQL service/container + `scripts/deploy-smoke.mjs --database postgres` |
| Compose 计划 | `scripts/deploy.mjs --target compose --database postgres --dry-run` |

## 打包产物

命令：

```bash
corepack pnpm package:dev
corepack pnpm package:release
```

输出：

```text
dist/packages/waggle-<version>-development/
dist/packages/waggle-<version>-development.tgz
dist/packages/waggle-<version>-release/
dist/packages/waggle-<version>-release.tgz
```

包内容包括：

- 根目录 `package.json`、lockfile、workspace / tsconfig 文件、`workspace.manifest.json`、`README.md`、`.env.example`、`PACKAGE-QUICKSTART.zh-CN.md`
- `Dockerfile`、`.dockerignore`、`docker-compose.yml`
- `config/`、`docs/`、`examples/`、`scripts/`
- `dist/waggle.manifest.json`
- Control Plane、Runner、CLI、Dev Console、protocol、core、runtime-pi packages 的编译后 `dist` 输出
- `release-manifest.json`

## Release checklist

1. 确认 `package.json` version 已最终确定。
2. 在本地或 CI 运行 `corepack pnpm check`。
3. 使用 `corepack pnpm package:release` 构建 release 包。
4. 检查 `dist/packages/waggle-<version>-release/release-manifest.json`。
5. 验证 SQLite 和 PostgreSQL smoke checks。
6. 验证 Compose dry-run 输出。
7. 确认目标环境变量、image tag、暴露端口、PostgreSQL volume 和备份策略。
8. 只有在获得明确批准后才应用部署。

## SDK 发布边界

Public SDK 从 sibling `waggle-sdk` 仓库发布。Waggle Control Plane 打包不会发布 `@crewbeelab/waggle-sdk`；SDK 发布由 `waggle-sdk/.github/workflows/publish.yml` 处理。
