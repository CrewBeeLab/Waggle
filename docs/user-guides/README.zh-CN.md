# 用户与运维指南

这些文档面向需要构建、打包、安装、部署或配置 Waggle 的开发者、运维人员和 Desktop 用户。

## 指南

| 文档 | 读者 | 用途 |
| --- | --- | --- |
| [deployment.zh-CN.md](./deployment.zh-CN.md) | 所有用户 / 运维人员 | 顶层部署概览与快速开始。 |
| [cicd.zh-CN.md](./cicd.zh-CN.md) | Waggle 开发者 / 发布工程师 | 完整 CI/CD、数据库选择、打包、开发 / 发布、Desktop / Compose 构建路径。 |
| [linux-server-build-deploy.zh-CN.md](./linux-server-build-deploy.zh-CN.md) | 技术运维用户 | Linux 服务器 Docker Compose + PostgreSQL 构建、部署、运维手册。 |
| [windows-desktop-build-deploy.zh-CN.md](./windows-desktop-build-deploy.zh-CN.md) | Windows Desktop 用户 / 开发者 | SQLite Desktop Local 与 PostgreSQL Advanced Local 构建、运行、打包手册。 |
| [model-configuration.zh-CN.md](./model-configuration.zh-CN.md) | 运维人员 / 开发者 | LLM provider、model、API key 配置。 |

## 常用命令

```bash
corepack pnpm setup
corepack pnpm check
corepack pnpm package:dev
corepack pnpm package:release
```

## 部署原则

- `WAGGLE_PROFILE` 描述运行时 / 部署场景。
- `WAGGLE_STORAGE_DRIVER` 选择数据库驱动，并且与 profile 相互独立。
- SQLite 是 Desktop Local 嵌入式选项。
- PostgreSQL 是 Advanced Local 和 Server Single Node 的 Docker Compose 后端。
- 原始 LLM provider key 不存储在 Waggle DB 中；请配置凭据引用，并使用环境变量或部署 secret 保存真实密钥。
