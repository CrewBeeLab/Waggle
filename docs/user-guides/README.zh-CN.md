# 用户与运维指南

这些文档面向需要构建、打包、安装、部署、运维或配置 Waggle 的开发者、运维人员和 Desktop 用户。

## 指南

| 文档 | 读者 | 用途 |
| --- | --- | --- |
| [build-deploy-operate.zh-CN.md](./build-deploy-operate.zh-CN.md) | 所有用户 / 运维人员 | Desktop Local、Advanced Local、Server Single Node 的唯一构建 / 部署 / 运维手册。 |
| [task-execution.zh-CN.md](./task-execution.zh-CN.md) | 开发者 / 运维人员 / 接入方 | 通过 CLI 或直接 HTTP 执行 Waggle 任务、监听事件、处理确认并查看 evidence。 |
| [active-task-snapshot.zh-CN.md](./active-task-snapshot.zh-CN.md) | Desktop / 接入方 | 跨重启发现 active Run、稳定分页、Event watcher 恢复和隐私边界。 |
| [task-attention-feed.zh-CN.md](./task-attention-feed.zh-CN.md) | Desktop / 接入方 | 可续传的跨 Project 任务关注队列、游标、去重、权限和隐私边界。 |
| [cicd.zh-CN.md](./cicd.zh-CN.md) | Waggle 开发者 / 发布工程师 | CI workflow、必需检查、打包产物和 release gate。 |
| [model-configuration.zh-CN.md](./model-configuration.zh-CN.md) | 运维人员 / 开发者 | LLM provider、model、API key 配置。 |

## 常用命令

```bash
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
