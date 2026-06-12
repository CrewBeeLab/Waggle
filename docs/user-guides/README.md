# User and Operations Guides

These documents are for developers, operators, and Desktop users who need to build, package, install, deploy, or configure Waggle.

简体中文版本：[README.zh-CN.md](./README.zh-CN.md)

## Guides

| Document | Audience | Purpose |
| --- | --- | --- |
| [deployment.md](./deployment.md) | all users/operators | Top-level deployment overview and quick starts. |
| [cicd.md](./cicd.md) | Waggle developers / release engineers | Complete CI/CD, database selection, package, development/release, Desktop/Linux build paths. |
| [linux-server-build-deploy.md](./linux-server-build-deploy.md) | technical operations users | Linux server Docker Compose + PostgreSQL build/deploy/operate manual. |
| [windows-desktop-build-deploy.md](./windows-desktop-build-deploy.md) | Windows Desktop users / developers | SQLite Desktop Local and PostgreSQL Advanced Local build/run/package manual. |
| [model-configuration.md](./model-configuration.md) | operators / developers | LLM provider/model/API key configuration. |

## Common commands

```bash
corepack pnpm setup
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
