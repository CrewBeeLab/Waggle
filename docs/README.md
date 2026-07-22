# Waggle Documentation

This directory is organized into two audiences:

- [User and Operations Guides](./user-guides/README.md): build, package, deployment, operations, and model configuration.
- [Development Documentation](./development/README.md): architecture, product/engineering design, implementation plans, protocol/API contracts, storage architecture, runtime design, and testing strategy.

Workspace-wide product and public-contract documents may also exist outside this repository directory. Treat those as sibling views for product, SDK, and protocol readers, not as replacements for the Waggle implementation docs here.

## Start here

| Need | Document |
| --- | --- |
| Start the standard Windows local Waggle from current source | [user-guides/cicd.md](./user-guides/cicd.md), then [user-guides/build-deploy-operate.md](./user-guides/build-deploy-operate.md#workspace-windows-default-startup) |
| Build, deploy, restart, and operate Waggle in every supported environment | [user-guides/build-deploy-operate.md](./user-guides/build-deploy-operate.md) |
| Submit and execute tasks from the CLI or direct HTTP calls | [user-guides/task-execution.md](./user-guides/task-execution.md) |
| 冷启动后恢复跨 Project 的 active Run watcher | [user-guides/active-task-snapshot.zh-CN.md](./user-guides/active-task-snapshot.zh-CN.md) |
| 接入可续传的跨 Project 任务关注队列 | [user-guides/task-attention-feed.zh-CN.md](./user-guides/task-attention-feed.zh-CN.md) |
| 接入 Artifact Center 列表、安全预览与分块下载 | [development/artifact-center-contract.zh-CN.md](./development/artifact-center-contract.zh-CN.md) |
| Understand CI workflows, required checks, package artifacts, and release gates | [user-guides/cicd.md](./user-guides/cicd.md) |
| Configure LLM provider/model/API key | [user-guides/model-configuration.md](./user-guides/model-configuration.md) |
| Implement or test model Catalog/Connection integration | [development/model-catalog-connections-requirements.md](./development/model-catalog-connections-requirements.md) |
| Choose the right unit, contract, integration, packaged Docker, or live run test | [development/testing-strategy.md](./development/testing-strategy.md) |
| 验收复杂编程任务、高频 ToolCall、确认恢复和 SSE 续传 | [development/tool-live-acceptance.zh-CN.md](./development/tool-live-acceptance.zh-CN.md) |
| 接入长任务安全进度、增量 SSE 与 Tool failure taxonomy | [development/run-progress-tool-failure-contract.zh-CN.md](./development/run-progress-tool-failure-contract.zh-CN.md) |
| Understand implementation architecture | [development/architecture.md](./development/architecture.md) |
| Understand storage capability levels | [development/storage-profile-architecture.md](./development/storage-profile-architecture.md) |

## Verification quick path

| Situation | Command / validation |
| --- | --- |
| Normal source change | `npm run check` from the `waggle/` repository root. |
| Focused inner-loop check | `npm run build:ts`, then a targeted `node --test --test-name-pattern ... test/<file>.mjs`. |
| Package or Desktop integration change | `npm run package:dev`, restart the packaged Compose deployment, then verify `/health`, `/doctor`, `/compatibility`, and a real run/evidence path. |
| Unqualified local startup in the framework Windows workspace | Build with `corepack pnpm package:dev`, deploy the generated development package with `development + developer-lite + postgres`, then verify Compose and the three HTTP diagnostics. |
| Public contract change | `npm run test:contract`, `npm run verify:sdk-drift`, and the matching `waggle-sdk` checks. |

## Repository documentation rules

- Source of public contracts: `packages/protocol`.
- Do not reintroduce local mirror copies of root product, PRD, SDK, or integration documents.
- Keep operator/user documents under `docs/user-guides/`.
- Keep design, plans, architecture, and implementation documents under `docs/development/`.
- Secrets must be documented as references or environment variables; never include real API keys or tokens.
