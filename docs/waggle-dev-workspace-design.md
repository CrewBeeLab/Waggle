# Waggle Dev Workspace 设计文档

## 核心结论

当前工程根目录就是 `waggle-dev`。本工作区采用：

```text
平行仓库 + 同根工作区 + 协议主从 + 合同测试锁定
```

目录关系：

```text
waggle-dev/
├─ waggle/             # Waggle Control Plane / Core / Runtime / Dev Console，承载当前已实现功能
└─ wagge-ai-sdk/       # 本地目录：独立 CrewBeeLab/waggle-ai-sdk 仓，产出 @waggle-ai/sdk
```

公开仓库与包名：

```text
GitHub repo: CrewBeeLab/waggle-ai-sdk
npm package: @waggle-ai/sdk
local path:  waggle-dev/wagge-ai-sdk
```

最重要的工程原则：**Waggle 实现协议，SDK 封装协议；协议是两者之间唯一稳定桥。**

## 边界

- `waggle/` 拥有 Control Plane、Core、runtime adapters、runner workers、Tool Proxy、RunPermissionBoundary compiler、Trace/Audit、Dev Console 和部署。
- `wagge-ai-sdk/` 拥有 public TypeScript client、contracts kit、validators、events、tool-provider helpers、webhooks、testing fixtures、external examples 和 SDK docs。
- 两者不互相依赖实现；共同依赖 `waggle-protocol` / schema / OpenAPI / event contracts。
- 不使用 git submodule 作为主方案。

## 正确依赖方向

```text
waggle/packages/protocol
  ↑                         ↑
waggle/packages/core     wagge-ai-sdk/packages/sdk
```

禁止：

```text
waggle/packages/core → @waggle-ai/sdk
wagge-ai-sdk/packages/sdk → waggle/packages/core
wagge-ai-sdk/packages/sdk → waggle/apps/control-plane
wagge-ai-sdk/packages/sdk → waggle/packages/runtime-pi
waggle/packages/protocol → PI / Fastify / PostgreSQL / Redis / Kubernetes
```

## 迁移阶段

1. 建立同根工作区：root workspace files、`waggle/`、`wagge-ai-sdk/`、dependency-rule scripts。
2. 拆出 `waggle/packages/protocol`：公开合同、schemas、OpenAPI components、fixtures、error codes。
3. 建立 `@waggle-ai/sdk` 首版：client、contracts、schemas、validators、events、tool-provider、webhooks、testing、errors、examples。
4. 迁移 Waggle core：从依赖旧 `packages/sdk` 改为依赖 `packages/protocol` 与可选 `internal-contracts`。
5. 建立联合 demo 与 contract tests。

## Coding agent 规则

详见根目录 `AGENTS.md`。所有协议变更必须同步更新 protocol、OpenAPI / JSON Schema、SDK generated artifacts、fixtures、examples 和 compatibility matrix。
