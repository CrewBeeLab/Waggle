# Development Documentation

These documents are for Waggle maintainers and implementation contributors. They cover architecture, product/engineering plans, internal contracts, runtime design, storage design, and testing.

## Architecture and implementation

| Document | Purpose |
| --- | --- |
| [architecture.md](./architecture.md) | Control Plane and runtime architecture. |
| [current-implementation.md](./current-implementation.md) | Current implemented surfaces and status. |
| [engineering-framework.md](./engineering-framework.md) | Engineering framework and implementation conventions. |
| [data-model.md](./data-model.md) | Core data model. |
| [storage-profile-architecture.md](./storage-profile-architecture.md) | SQLite/PostgreSQL storage capability architecture. |
| [model-catalog-connections-requirements.md](./model-catalog-connections-requirements.md) | Model Catalog, reusable Connection, frontend/backend integration, security, and acceptance requirements. |
| [artifact-center-contract.zh-CN.md](./artifact-center-contract.zh-CN.md) | Artifact Center 公共合同、前端接入、安全预览、分块下载和生命周期语义。 |
| [governed-evidence-contract.zh-CN.md](./governed-evidence-contract.zh-CN.md) | 普通用户 Governed Run Evidence 类型、分页、脱敏、生命周期与前端接入。 |
| [filesystem-design-v0.1.md](./filesystem-design-v0.1.md) | Filesystem binding, Desktop local, Docker managed workspace, and bind-mount design. |
| [observability.md](./observability.md) | Observability model. |
| [testing-strategy.md](./testing-strategy.md) | Testing strategy and verification surfaces. |
| [tool-live-acceptance.zh-CN.md](./tool-live-acceptance.zh-CN.md) | 复杂编程任务、高频工具调用、故障恢复和 5+1 live 验收。 |
| [resilience-acceptance.zh-CN.md](./resilience-acceptance.zh-CN.md) | 部署态 Attention retention、反复长故障恢复与 accepted Run authority 验收。 |

## Protocol, permissions, runtime, and integrations

| Document | Purpose |
| --- | --- |
| [api-contract.md](./api-contract.md) | API and protocol contract notes. |
| [permission-model.md](./permission-model.md) | Permission model and boundary semantics. |
| [tool-registry.md](./tool-registry.md) | Tool registry and Tool Proxy design. |
| [sandbox-runtime.md](./sandbox-runtime.md) | Sandbox runtime design. |
| [pi-adapter.md](./pi-adapter.md) | PI adapter design. |
| [pi-runtime-adapter-integration.md](./pi-runtime-adapter-integration.md) | PI runtime adapter integration details. |
| [memory-plane.md](./memory-plane.md) | Memory plane design. |

## Plans and internal design notes

| Document | Purpose |
| --- | --- |
| [control-plane-mvp-plan.md](./control-plane-mvp-plan.md) | Control Plane MVP implementation plan. |
| [internal/waggle-framework-v0.7.md](./internal/waggle-framework-v0.7.md) | Internal framework design note. |
| [internal/waggle-project-workspace-v0.3.md](./internal/waggle-project-workspace-v0.3.md) | Internal project/workspace design note. |

## Boundary with user guides

Build, deployment, operator runbooks, Desktop instructions, and LLM model configuration belong in [../user-guides/](../user-guides/README.md).
