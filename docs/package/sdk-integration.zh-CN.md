# Waggle SDK 外部产品接入简明指南

本文面向 Waggle Desktop、Honeydo 等外部产品的前端、后端和运维人员。Waggle 安装包提供 Control Plane；外部产品通过公开 npm 包 `@crewbeelab/waggle-sdk` 接入，不直接导入 Waggle core/runtime/control-plane 源码。

## 当前实现口径

| 项 | 当前值 |
| --- | --- |
| Waggle Control Plane | `0.7.0` |
| Public SDK | `@crewbeelab/waggle-sdk` `0.8.x`，当前 sibling repo 为 `0.8.2` |
| 默认本机 API | `http://127.0.0.1:8080` |
| 推荐交互入口 | `@crewbeelab/waggle-sdk/interactive` |
| 推荐产品能力入口 | `@crewbeelab/waggle-sdk/provider`、`@crewbeelab/waggle-sdk/provider-http`、`@crewbeelab/waggle-sdk/provider-client` |

边界：

- SDK 只通过 HTTP/SSE 调用 Control Plane。
- SDK 不编译 `RunPermissionBoundary`，不替代 Tool Proxy，不执行 Agent runtime，不拥有业务数据库。
- 外部产品后端拥有业务数据和最终业务写入。
- Waggle 拥有 Agent runtime governance、RunPermissionBoundary、Tool Proxy、trace/audit/evidence。

## 接入形态

### Waggle Desktop

Waggle Desktop 是用户与 Agent 对话的产品客户端。Desktop 通过 SDK 连接本机或远端 Waggle Control Plane：

1. 连接 Control Plane。
2. 创建或解析 Project。
3. 创建 Run。
4. 通过 SSE / polling 监听 RunEvent。
5. 展示 Agent 回复、确认请求、证据与错误。

Desktop 不需要理解 `workspaceId`，也不应直接调用 Waggle core。

### Honeydo 或其他外部产品

外部产品通常分为两条链路：

| 链路 | 位置 | 作用 |
| --- | --- | --- |
| Product UI / Backend -> Waggle | 产品前端或后端 | 创建 Project / Run，监听事件，展示确认，读取证据。 |
| Product Provider -> Waggle Tool Proxy | 产品后端服务 | 暴露产品工具、上下文、回调、确认描述；执行被允许的产品能力。 |

业务写入仍由产品后端完成。Agent 需要修改业务数据时，应先产出 proposal 或 ask，由产品 UI/Backend 确认后再提交。

## 安装 SDK

```bash
pnpm add @crewbeelab/waggle-sdk
```

Control Plane 本地验证：

```bash
curl http://127.0.0.1:8080/waggle/v1/health
curl http://127.0.0.1:8080/waggle/v1/doctor
```

## 交互接入：创建 Project、Run、监听事件

```ts
import { createWaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";

const waggle = createWaggleInteractiveClient({
  apiBaseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8080",
  auth: { type: "none" }
});

const doctor = await waggle.doctor();
if (doctor.status !== "ok") throw new Error("Waggle Control Plane is not ready");

const project = await waggle.resolveProject({
  displayName: "Honeydo default project",
  templateId: "product-provider-default",
  metadata: {
    labels: ["honeydo"],
    product: "honeydo"
  }
});

const run = await waggle.createRun({
  projectId: project.projectId,
  agentPackageId: "honeydo.todo-manager",
  actorRef: "user:yong",
  input: { task: "整理我本周的待办事项" },
  idempotencyKey: "honeydo:user:yong:msg:001"
});

for await (const state of waggle.watchRun(run.runId)) {
  console.log(state.status, state.lastSequence);
  for (const confirmation of state.pendingConfirmations) {
    console.log("pending confirmation", confirmation);
  }
}

const evidence = await waggle.fetchEvidence(run.runId);
console.log(evidence.run, evidence.events.length);
```

生产接入建议：

- 使用稳定 `idempotencyKey`，避免消息重试创建重复 Run。
- 将产品用户映射到 `actorRef`，例如 `user:<product-user-id>`。
- 使用 `external` / metadata 在产品侧保存 Project 映射关系。
- UI 展示产品语义，不展示 raw tool name、RunPermissionBoundary 或 Tool Proxy 内部细节。

## 产品能力接入：Provider 服务

产品后端可以使用 SDK 定义 ProviderBundle，并通过 HTTP Provider Router 暴露给 Waggle。

```ts
import { createProviderServer, defineProviderBundle } from "@crewbeelab/waggle-sdk/provider";
import { createHttpProviderRouter } from "@crewbeelab/waggle-sdk/provider-http";

const bundle = defineProviderBundle({
  schemaVersion: "waggle.provider-bundle.v0.2",
  providerId: "honeydo",
  version: "0.1.0",
  displayName: "Honeydo Provider",
  transport: {
    protocol: "http",
    baseUrl: "https://honeydo.example/waggle-provider/v1",
    auth: { mode: "service_token", credentialScope: "provider_transport_only" }
  },
  capabilities: { tools: [], contexts: [], callbacks: [], confirmations: [] },
  compatibility: { waggleProtocol: "waggle.v1alpha7", providerSchema: "waggle.provider-bundle.v0.2" }
});

const provider = createProviderServer({ bundle });

provider.tool(
  "honeydo.todo.search",
  {
    description: "Search user todos",
    namespace: "honeydo.todo",
    version: "0.1.0",
    effect: "read",
    riskLevel: "low",
    inputSchema: { type: "object" },
    outputSchema: { type: "object" },
    requiredScope: "todo:read",
    confirmationRequired: false,
    resourceScopes: ["todos"],
    implementationEndpoint: "/tools/invoke",
    auditPolicy: "summary",
    timeoutMs: 10000,
    retryPolicy: { maxAttempts: 1 },
    directBusinessWrite: false,
    toolProxyRequired: true
  },
  async (_ctx, payload) => {
    return { status: "ok", output: { items: [] }, metadata: { query: payload.input } };
  }
);

export const router = createHttpProviderRouter(provider, {
  auth: { mode: "service_token", token: process.env.WAGGLE_PROVIDER_TOKEN! }
});
```

将 `router.fetch(request)` 挂到产品后端 HTTP 框架中。Router 处理这些 Provider Protocol 路径：

- `GET /health`
- `POST /capabilities/resolve`
- `POST /tools/invoke`
- `POST /contexts/fetch`
- `POST /callbacks/deliver`
- `POST /confirmations/describe`

## 在 Waggle 注册 Provider

产品后端或运维工具使用 SDK client 注册 ProviderBundle、安装 Provider，并将安装实例绑定到 tenant / project / actor 范围。

```ts
import { createWaggleClient } from "@crewbeelab/waggle-sdk/client";
import { registerProviderBundle, installProvider, createProviderAvailability } from "@crewbeelab/waggle-sdk/provider-client";

const client = createWaggleClient({
  baseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8080",
  auth: { type: "none" }
});

await registerProviderBundle(client, bundle);

const installation = await installProvider(client, {
  providerId: "honeydo",
  providerVersion: "0.1.0",
  externalSystemId: "honeydo-prod",
  tenantRef: "tenant:yong",
  authRef: "env:WAGGLE_PROVIDER_TOKEN",
  transport: {
    protocol: "http",
    baseUrl: "https://honeydo.example/waggle-provider/v1",
    auth: { mode: "service_token", credentialScope: "provider_transport_only" }
  }
});

await createProviderAvailability(client, {
  providerInstallationId: installation.id,
  scope: { type: "tenant", tenantRef: "tenant:yong" },
  allowedCapabilities: ["honeydo.todo.search"],
  status: "active"
});
```

`ProviderAvailability` 只是候选可用范围，不等于本次 Run 的授权。真正运行时权限由 Waggle 解析为 `RunProviderSurface` 和 `RunPermissionBoundary` 后，经 Tool Proxy 执行。

## 确认与业务写入

高风险或业务写入操作不应由 Agent 直接提交。推荐流程：

1. Provider tool 返回 ask / proposal。
2. Waggle 记录 confirmation / evidence。
3. Product UI 展示业务确认卡。
4. Product Backend 根据用户确认执行最终业务写入。
5. Product Backend 把结果回写 Waggle evidence / callback 链路。

## 接入验收清单

- Control Plane `/health`、`/doctor` 正常。
- SDK `doctor()` 返回 `status: ok`。
- Project 能被创建或复用。
- Run 能创建，事件流能到达 UI。
- 确认请求能在产品 UI 中展示并被决定。
- Evidence 能按 runId 拉取。
- Provider `/health` 可访问。
- Provider tool 调用必须经过 Waggle Tool Proxy。
- 产品后端仍拥有业务数据库和最终写入。
