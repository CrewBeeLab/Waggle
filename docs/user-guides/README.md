# User and Operations Guides

These documents are for developers, operators, and Desktop users who need to build, package, install, deploy, operate, or configure Waggle.

简体中文版本：[README.zh-CN.md](./README.zh-CN.md)

## Guides

| Document | Audience | Purpose |
| --- | --- | --- |
| [build-deploy-operate.md](./build-deploy-operate.md) | all users/operators | Single manual for Desktop Local, Advanced Local, and Server Single Node build/deploy/operations. |
| [task-execution.md](./task-execution.md) | developers / operators / integrators | Run Waggle tasks through CLI or direct HTTP, watch events, handle confirmations, and inspect evidence. |
| [active-task-snapshot.zh-CN.md](./active-task-snapshot.zh-CN.md) | Desktop / integration developers | 中文跨重启 active task snapshot、稳定分页、Event watcher 恢复与隐私合同。 |
| [task-attention-feed.zh-CN.md](./task-attention-feed.zh-CN.md) | Desktop / integration developers | 中文 Task Attention Feed cursor、分页、去重、权限和隐私合同。 |
| [cicd.md](./cicd.md) | Waggle developers / release engineers | CI workflows, required checks, package artifacts, and release gates. |
| [model-configuration.md](./model-configuration.md) | operators / developers | LLM provider/model/API key configuration. |

## Common commands

```bash
corepack pnpm check
corepack pnpm package:dev
corepack pnpm package:release
```

## Deployment principles

- `WAGGLE_PROFILE` describes the runtime/deployment scenario.
- `WAGGLE_STORAGE_DRIVER` selects the database driver and is independent from profile.
- SQLite is the Desktop Local embedded option.
- PostgreSQL is the Docker Compose backend for Advanced Local and Server Single Node.
- Raw LLM provider keys are not stored in Waggle DB; configure credential references and environment/deployment secrets.
