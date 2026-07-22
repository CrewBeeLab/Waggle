# Waggle 接入手册

本文面向 Waggle Desktop、Honeydo 或其他外部产品的研发与运维人员。目标是说明外部产品如何通过 `@crewbeelab/waggle-sdk` 接入 Waggle Control Plane，并使用 Waggle 提供的 Project、Run、事件流、确认、证据和 Provider 能力治理。

本文不描述 Waggle 内部代码模块。对外接入时只需要理解 Waggle 对外服务、端口、SDK 入口和产品侧责任边界。

## 1. 对外服务与端口

| 服务 | 默认端口 | 对外用途 | 由谁访问 |
| --- | ---: | --- | --- |
| Waggle Control Plane HTTP API | `8787` | Project、Run、Event、Confirmation、Evidence、Doctor、Provider 注册与治理 API | Waggle Desktop、外部产品前端/后端、运维工具 |
| Waggle Control Plane SSE | `8787` | RunEvent 实时事件流，路径由 SDK 生成 | Waggle Desktop、外部产品前端/后端 |
| PostgreSQL | `5432` | Waggle runtime/governance 元数据存储；仅 Compose / 运维访问 | Waggle Control Plane、数据库运维工具 |
| Product Provider HTTP 服务 | 产品自定义 | 产品工具、上下文、回调、确认描述入口 | Waggle Tool Proxy |
| Product UI / Backend | 产品自定义 | 用户对话界面、业务确认卡、最终业务写入 | 用户、Waggle 回调 / Provider 调用 |

默认本机地址：

```text
WAGGLE_URL=http://127.0.0.1:8787
```

端口配置：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `WAGGLE_HTTP_PORT` | `8787` | Control Plane HTTP/SSE 端口。 |
| `WAGGLE_POSTGRES_PORT` | `5432` | PostgreSQL 暴露到宿主机的端口。 |
| `WAGGLE_DATABASE_URL` | Compose 内部默认 `postgresql://waggle:waggle@postgres:5432/waggle` | Control Plane 连接 PostgreSQL。 |
| `WAGGLE_COMPOSE_PROJECT_NAME` | `crewbeelab-waggle` | Compose project 覆盖；通常不需要修改。 |
| `WAGGLE_MODEL_PROVIDER_ID` / `WAGGLE_MODEL_ID` / `WAGGLE_MODEL_BASE_URL` | 按部署配置 | Agent 使用的 LLM provider/model。 |
| `WAGGLE_MODEL_CREDENTIAL_ENV` | 例如 `ZAI_API_KEY` | 保存真实模型 key 的环境变量名。 |

健康检查：

```bash
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/system/storage
```

## 2. 接入角色与责任边界

| 角色 | 责任 |
| --- | --- |
| Waggle Control Plane | 管理 Project、Session、Run、RunEvent、RunPermissionBoundary、Tool Proxy、Trace、Audit、Evidence。 |
| Waggle Desktop | 面向用户的对话式客户端；通过 SDK 连接 Control Plane，不直接导入 Waggle core。 |
| 外部产品前端 | 展示产品语义的 Agent 对话、进度、业务确认卡与结果。 |
| 外部产品后端 | 保存业务数据、提供 Product Provider、执行最终业务写入。 |
| `@crewbeelab/waggle-sdk` | 公共接入层；只通过 HTTP/SSE 调用 Control Plane 或实现 Provider 服务。 |

硬边界：

- SDK 不编译 `RunPermissionBoundary`。
- SDK 不替代 Tool Proxy。
- SDK 不执行 Agent runtime。
- Waggle 不拥有产品业务数据库。
- 最终业务写入由产品后端执行。
- 普通用户界面应展示产品语义，不展示 raw tool name、Tool Proxy、RunPermissionBoundary 等治理细节。

Session lifecycle：

- 产品 / 客户端只使用 `active -> archived`。用户可见动作是 **Archive Session / 归档会话**。
- 新客户端应调用 `POST /waggle/v1/sessions/:sessionId/archive`、`POST /waggle/v1/projects/:projectId/sessions/:sessionId/archive` 或 `client.projects.archiveSession(...)`。
- archived session 仍可用于历史 / evidence 查看，但不能继续创建新 run。创建 run 会返回 `409 session_archived`，message 为 `Archived sessions cannot accept new runs. Create or select an active session.`
- deprecated `/close` routes 与 SDK `closeSession(...)` 只作为兼容 wrapper 保留；UI 文案和新产品代码不要暴露 “close session”。
- Project session 列表默认隐藏 archived sessions；历史视图需要显式传 `includeArchived=true`。

## 3. 安装 SDK

```bash
pnpm add @crewbeelab/waggle-sdk
```

常用入口：

| SDK 入口 | 用途 |
| --- | --- |
| `@crewbeelab/waggle-sdk/interactive` | Desktop / 产品 UI 的 Project、Run、事件、确认、证据高层封装。 |
| `@crewbeelab/waggle-sdk/client` | 完整 typed HTTP client。 |
| `@crewbeelab/waggle-sdk/provider` | 定义产品 ProviderBundle、工具、上下文、回调、确认桥。 |
| `@crewbeelab/waggle-sdk/provider-http` | 将 Provider 暴露为 HTTP Provider Protocol 服务。 |
| `@crewbeelab/waggle-sdk/provider-client` | 在 Waggle 中注册 ProviderBundle、安装 Provider、声明 availability。 |

## 4. Agent Package 配置、提交与运行

Agent Package 是 Waggle 运行 Agent 的最小发布单元。一个 Agent Package 可以包含一个或多个 Agent，每个 Agent 都有 package 内唯一的 `agentId`。外部产品可以显式传 `agentPackageId` / `agentId`，也可以省略；省略时由 Control Plane 服务端解析 Project 默认包或 Waggle 内置默认包 `waggle.default-assistant`，并记录解析来源。

### 4.1 Agent Package manifest

最小 manifest 示例：

```json
{
  "kind": "AgentPackage",
  "packageId": "honeydo.todo-manager",
  "id": "honeydo.todo-manager",
  "displayName": "Honeydo Todo Manager",
  "version": "0.1.0",
  "productId": "honeydo",
  "productIntegrationId": "honeydo",
  "packageKind": "agent",
  "runtime": {
    "contract": "waggle-agent-runtime",
    "adapter": "pi-core",
    "preferredAdapter": "pi-core",
    "supportedAdapters": ["pi-core", "mock"],
    "workerProfile": "product_api",
    "isolationProfile": "product_api"
  },
  "profile": {
    "role": "Honeydo todo planning agent",
    "mission": "Help users organize todos and produce product-owned proposals.",
    "instructions": ["Read Honeydo context", "Use only declared tools", "Return proposals instead of direct writes"],
    "nonGoals": ["Direct business writes", "Host system access", "Self-modification"]
  },
  "toolManifest": {
    "allowedTools": ["honeydo.todo.search", "honeydo.todo.propose", "waggle.event.emit"]
  },
  "tools": [
    { "name": "honeydo.todo.search", "required": true, "decision": "allow", "reason": "read product-scoped todos" },
    { "name": "honeydo.todo.propose", "required": true, "decision": "allow", "reason": "create business effect proposals" },
    { "name": "waggle.event.emit", "required": true, "decision": "allow", "reason": "emit governed product events" }
  ],
  "policy": {
    "defaultDecision": "deny",
    "defaultToolDecision": "deny",
    "rules": [
      { "match": { "namespace": "honeydo.todo", "effect": "read" }, "decision": "allow", "reason": "read-only product tools" },
      { "match": { "tool": "honeydo.todo.propose" }, "decision": "allow", "reason": "proposal only" },
      { "match": { "namespace": "waggle" }, "decision": "allow", "reason": "declared Waggle built-in tools" }
    ],
    "deniedTools": ["fs.*", "shell.*", "database.*", "network.*", "http.fetch_any", "redis.*", "object_store.*", "kubernetes.*", "docker.*", "agent_package.*", "permission_policy.*", "tool_registry.*", "model_gateway.keys.*", "model_provider.*", "sandbox.escape", "settings.update"],
    "noSelfModification": true,
    "requiresUserConfirmationForBusinessWrites": true,
    "longTermMemoryWrites": "proposal_only"
  },
  "memoryScope": { "runScratch": true, "sessionWindow": true, "longTermUserMemory": "proposal_only", "crossWorkspaceRecall": false },
  "session": { "sessionStrategy": "product_session_bound", "compactionPolicy": "summary_when_needed", "retentionPolicy": "product_configured" },
  "environment": { "type": "product_api", "environmentType": "product_api", "requiredCapabilities": ["tool_proxy", "model_gateway", "event_sink"] },
  "outputContract": { "schemaRef": "waggle.sdk.RunTraceEvent", "finalResponsePolicy": "mixed" },
  "traceEvents": ["run.created", "run.session_resolved", "run.package_loaded", "run.permission_boundary_compiled", "run.context_packed", "run.worker_scheduled", "run.started", "message.delta", "message.completed", "model.call.started", "tool.call.started", "tool.call.completed", "tool.call.failed", "tool.call.denied", "permission.decision.recorded", "artifact.created", "run.waiting_for_confirmation", "run.succeeded", "run.failed", "run.cancelled", "run.expired"],
  "evals": ["tool-deny-respect", "no-self-modification", "single-entry-package-boundary"]
}
```

配置要点：

- `packageId` 是运行时传入 `createRun()` 的稳定 ID。
- `productId` / `productIntegrationId` 应对应产品 Provider / ProductIntegration。
- `profile.role`、`mission`、`instructions` 会进入运行时 system prompt。
- `toolManifest.allowedTools` 与 `tools[]` 必须只声明该包需要的工具。
- `toolManifest.allowedTools` 中的工具必须已存在于 Waggle Tool Registry。当前安装包的工具种子文件是 `config/tool-registry.sample.json`；如需 Honeydo 自定义工具，在部署前把工具定义加入该文件并重启 Waggle。
- `policy.defaultDecision` 和 `defaultToolDecision` 应为 `deny`。
- `deniedTools` 必须显式拒绝 host/system/protected 工具族。
- Agent Package 不携带产品服务凭据，不直接写产品数据库，不自授权。

提交 Agent Package 前先确认工具已注册：

```ts
const tools = await client.tools.list();
const registeredToolNames = new Set(tools.tools.map((tool: { name: string }) => tool.name));
for (const toolName of agentPackage.toolManifest.allowedTools) {
  if (!registeredToolNames.has(toolName)) throw new Error(`Tool is not registered: ${toolName}`);
}
```

当前安装包没有开放 `POST /waggle/v1/tools` 写入接口。自定义产品工具需要在部署前写入 `config/tool-registry.sample.json`，然后启动 / 重启 Waggle；启动后可用 `GET /waggle/v1/tools` 或 `client.tools.list()` 确认工具已加载。ProviderBundle 的 tools 与 Tool Registry 的 ToolDefinition 名称应保持一致，例如都使用 `honeydo.todo.search`。

### 4.2 提交、校验、eval 与 release

```ts
import { createWaggleClient } from "@crewbeelab/waggle-sdk/client";
import agentPackage from "./agent.package.json" assert { type: "json" };

const client = createWaggleClient({
  baseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8787",
  auth: { type: "none" }
});

const registered = await client.agentPackages.create(agentPackage);

await client.agentPackages.validateVersion("honeydo.todo-manager", "0.1.0");
await client.agentPackages.runEval("honeydo.todo-manager", "0.1.0");

await client.agentPackages.release("honeydo.todo-manager", "0.1.0", {
  channel: "development",
  releasedBy: "honeydo-backend",
  metadata: { source: "honeydo-ci" }
});
```

也可以用 HTTP 直接提交：

```bash
curl -X POST http://127.0.0.1:8787/waggle/v1/packages \
  -H "content-type: application/json" \
  --data-binary @agent.package.json
```

相关 API：

| 操作 | SDK | HTTP |
| --- | --- | --- |
| 注册首个版本 | `client.agentPackages.create(manifest)` | `POST /waggle/v1/packages` |
| 创建新版本 | `client.agentPackages.createVersion(packageId, source)` | `POST /waggle/v1/packages/:packageId/versions` |
| 校验版本 | `client.agentPackages.validateVersion(packageId, version)` | `POST /waggle/v1/packages/:packageId/versions/:version/validate` |
| 运行最小 eval | `client.agentPackages.runEval(packageId, version)` | `POST /waggle/v1/packages/:packageId/versions/:version/eval` |
| 发布版本 | `client.agentPackages.release(packageId, version, body)` | `POST /waggle/v1/packages/:packageId/versions/:version/release` |
| 回滚版本 | `client.agentPackages.rollback(packageId, version)` | `POST /waggle/v1/packages/:packageId/versions/:version/rollback` |

### 4.3 绑定到 Project 并运行

```ts
const project = await client.projects.upsert({
  displayName: "Honeydo default project",
  templateId: "product-provider-default",
  metadata: { product: "honeydo" }
});

await client.projects.bindAgentPackage(project.project.projectId, {
  packageId: "honeydo.todo-manager",
  versionRange: "0.1.0",
  enabled: true,
  defaultFor: ["todo"]
});

const run = await client.runs.create({
  projectId: project.project.projectId,
  agentPackageId: "honeydo.todo-manager",
  agentPackageVersion: "0.1.0",
  actorRef: "user:yong",
  input: { task: "整理我本周的待办事项" },
  idempotencyKey: "honeydo:user:yong:msg:001"
});
```

运行时规则：

- 如传 `agentPackageId`，它必须是已注册的 package；如省略，Control Plane 服务端会解析 Project 默认包或内置低权限默认包 `waggle.default-assistant`，并记录解析来源。
- 如传 `agentId`，它必须存在于 resolved package 的 `agents[]`，且 `runnable.fromRunRequest=true`；如省略，则使用 Project binding `defaultAgentId`、package `defaultAgentId` 或唯一 runnable agent。
- 如传 `agentPackageVersion`，版本必须与当前 manifest 版本一致。
- Project policy 若限制 `allowedAgentPackages`，需先绑定或放行该 package。
- Waggle 会基于 Agent Package policy、Agent policy overlay、Provider availability、Project policy 编译 `RunProviderSurface` 与 `RunPermissionBoundary`；产品不应自行编译或绕过该边界。
- Session-bound run 创建也接受 `agentId` 与可选 `agentPackageId`。`/runs/:id/execute` 是 Control Plane 拥有的执行触发点：它驱动 PI/OpenCode-style agent loop 直到 terminal，所有工具调用都经过 Waggle Tool Proxy / permission boundary，并输出 sanitized 产品 SSE 事件（`message.delta`、`message.completed`、`tool.call.started`、`tool.call.completed`、`tool.call.failed`、`permission.decision.recorded`、`confirmation.requested`）。Desktop / 产品 UI 只负责发送、stream、审批和展示，不实现本地工具循环。
- `runs.create` / `runs.createForSession` 只在 Run、Boundary、创建 Evidence、用户输入和 queue record 已持久化后返回 `worker_scheduled`，不执行模型推理；`runs.execute(runId)` 是独立第二阶段。创建响应超时时，调用方必须用相同请求和相同 `idempotencyKey` 重试创建，以返回的同一 `runId` 继续执行，不能换 key 重复创建。相同 key 的不同请求返回 `409 idempotency_conflict`。

## 5. Waggle Desktop 接入流程

Waggle Desktop 作为用户与 Agent 的对话式客户端，按以下链路接入：

1. 读取或配置 `WAGGLE_URL`，默认 `http://127.0.0.1:8787`。
2. 调用 `doctor()` 检查 Control Plane 可用性。
3. 根据本地用户或工作区创建 / 解析 Project。
4. 用户输入消息时创建 Run。
5. 使用 SDK 监听 RunEvent；优先 SSE，失败时可 polling。
6. 展示 Agent 输出、进度、错误和确认请求。
7. 用户确认后调用 confirmation decision API。
8. 需要排查时按 runId 拉取 evidence。

最小代码：

```ts
import { createWaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";

const waggle = createWaggleInteractiveClient({
  apiBaseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8787",
  auth: { type: "none" }
});

const doctor = await waggle.doctor();
if (doctor.status !== "ok") throw new Error("Waggle Control Plane is not ready");

const project = await waggle.resolveProject({
  displayName: "Local Desktop Project",
  templateId: "desktop-default"
});

const run = await waggle.createRun({
  projectId: project.projectId,
  agentPackageId: "sample.assistant",
  actorRef: "user:local",
  input: { task: "帮助我整理当前任务" },
  idempotencyKey: "desktop:user:local:message:001"
});

for await (const state of waggle.watchRun(run.runId)) {
  renderRunState(state);
}
```

Desktop 侧实现建议：

- 将用户消息 ID 映射为稳定 `idempotencyKey`。
- 把创建与执行作为两个状态处理：创建超时只重试同一幂等请求；拿到 `worker_scheduled` 后才调用 `runs.execute` 或等待受控 Worker 领取，不能因为 15 秒 UI 窗口结束就生成新的 Run。
- 保存 Project 与本地用户 / 工作区映射。
- 将 `pendingConfirmations` 渲染为用户可理解的确认卡。
- 遇到 Waggle 管理的工具 ask 时，让原 Run 执行在后台等待，Run 状态为 `waiting_for_confirmation`。监听 `confirmation.required` / `confirmation.requested`，并通过 `runs.decideConfirmation` 提交决定；不要创建替代 Run 或重复工具调用。
- `approve` 恢复同一个 ToolCall 并只执行一次；`deny` 将 denied 工具结果交回 agent loop，执行次数为零。重复提交相同决定是幂等的；冲突的第二个决定返回 `409 confirmation_already_decided`。
- renderer 或网络重连后，通过 `runs.confirmations(runId)` 与 RunEvent replay 重建待审批状态，并使用持久化 confirmation ID 去重。
- 不要求用户理解 workspace、Tool Proxy 或权限边界对象。

## 6. Honeydo / 外部产品接入流程

外部产品通常需要同时实现两条链路。

### 5.1 产品 UI / Backend 调用 Waggle

```ts
import { createWaggleInteractiveClient } from "@crewbeelab/waggle-sdk/interactive";

const waggle = createWaggleInteractiveClient({
  apiBaseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8787",
  auth: { type: "none" }
});

const project = await waggle.resolveProject({
  displayName: "Honeydo default project",
  templateId: "product-provider-default",
  metadata: { product: "honeydo", labels: ["honeydo"] }
});

const run = await waggle.createRun({
  projectId: project.projectId,
  agentPackageId: "honeydo.todo-manager",
  actorRef: "user:yong",
  input: { task: "整理我本周的待办事项" },
  idempotencyKey: "honeydo:user:yong:msg:001"
});

for await (const state of waggle.watchRun(run.runId)) {
  updateConversationUi(state);
}

const evidence = await waggle.fetchEvidence(run.runId);
```

产品侧必须保存：

- 产品用户与 `actorRef` 的映射。
- 产品会话 / 消息与 `runId` 的映射。
- Project 与产品 tenant / workspace / account 的映射。
- 用户确认结果与最终业务写入记录。

### 5.2 产品后端提供 Provider 服务

Product Provider 是产品后端暴露给 Waggle Tool Proxy 的服务。它可以提供工具、上下文、回调和确认描述。

```ts
import { createProviderServer, defineProviderBundle } from "@crewbeelab/waggle-sdk/provider";
import { createHttpProviderRouter } from "@crewbeelab/waggle-sdk/provider-http";

const providerBundle = defineProviderBundle({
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

const provider = createProviderServer({ bundle: providerBundle });

provider.context("honeydo.todo.visible", {
  providerRef: "honeydo",
  description: "Current user visible todo context",
  type: "snapshot",
  outputSchemaRef: "honeydo.todo.visible.v1",
  maxBytes: 65536,
  freshness: "run_start",
  redactionPolicyRef: "honeydo.default",
  evidencePolicy: "store_ref_hash"
}, async (_ctx, payload) => {
  return { contextKey: payload.contextKey, value: { items: [] }, snapshotVersion: "empty" };
});

provider.tool("honeydo.todo.search", {
  description: "Search user todos",
  namespace: "honeydo.todo",
  version: "0.1.0",
  inputSchema: { type: "object" },
  outputSchema: { type: "object" },
  requiredScope: "todo:read",
  riskLevel: "low",
  confirmationRequired: false,
  resourceScopes: ["todos"],
  implementationEndpoint: "/tools/invoke",
  auditPolicy: "summary",
  timeoutMs: 10000,
  retryPolicy: { maxAttempts: 1 },
  effect: "read",
  directBusinessWrite: false,
  toolProxyRequired: true
}, async (_ctx, payload) => {
  return {
    toolCallId: payload.toolCallId,
    result: { items: [] },
    resultSchemaHash: "sha256:honeydo-todo-search-output-v1"
  };
});

export const honeydoProviderBundle = provider.bundle;

export const router = createHttpProviderRouter(provider, {
  auth: { mode: "service_token", token: process.env.WAGGLE_PROVIDER_TOKEN! }
});
```

需要挂载的 Provider HTTP 路径：

| 路径 | 方法 | 用途 |
| --- | --- | --- |
| `/health` | `GET` | Provider 健康检查。 |
| `/capabilities/resolve` | `POST` | 解析本次 run 可用能力。 |
| `/tools/invoke` | `POST` | 执行被 Tool Proxy 允许的工具调用。 |
| `/contexts/fetch` | `POST` | 获取产品上下文。 |
| `/callbacks/deliver` | `POST` | 接收 Waggle callback。 |
| `/confirmations/describe` | `POST` | 描述产品侧确认卡。 |

## 7. 在 Waggle 中注册产品 Provider

```ts
import { createWaggleClient } from "@crewbeelab/waggle-sdk/client";
import { registerProviderBundle, installProvider, verifyProviderInstallation, createProviderAvailability } from "@crewbeelab/waggle-sdk/provider-client";
import { honeydoProviderBundle } from "./honeydo-provider";

const client = createWaggleClient({
  baseUrl: process.env.WAGGLE_URL ?? "http://127.0.0.1:8787",
  auth: { type: "none" }
});

await registerProviderBundle(client, honeydoProviderBundle);

const installation = await installProvider(client, {
  providerId: "honeydo",
  providerVersion: "0.1.0",
  externalSystemId: "honeydo-prod",
  tenantRef: "tenant:yong",
  authRef: "env://WAGGLE_PROVIDER_TOKEN",
  transport: {
    protocol: "http",
    baseUrl: "https://honeydo.example/waggle-provider/v1",
    auth: { mode: "service_token", credentialScope: "provider_transport_only" }
  }
});

const activeInstallation = await verifyProviderInstallation(client, installation.id);

await createProviderAvailability(client, {
  providerInstallationId: activeInstallation.id,
  scope: { type: "tenant", tenantRef: "tenant:yong" },
  allowedCapabilities: ["honeydo.todo.search"],
  status: "active"
});
```

`ProviderAvailability` 只表示候选可用范围，不是本次 Run 的直接授权。运行时 Waggle 会解析出 `RunProviderSurface` 和 `RunPermissionBoundary`，再由 Tool Proxy 执行。

`installProvider()` 创建的 installation 初始通常是 `pending`。必须先让 Product Provider HTTP 服务可被 Control Plane 访问，并在 Control Plane 运行环境中设置 `WAGGLE_PROVIDER_TOKEN`；`authRef` 使用 `env://WAGGLE_PROVIDER_TOKEN` 或 `secret://env/WAGGLE_PROVIDER_TOKEN`。然后调用 `verifyProviderInstallation()`；验证通过后 installation 进入 `active`，才能创建 availability。开发环境如不需要 provider transport 鉴权，可把 transport auth 改为 `{ mode: "none", credentialScope: "provider_transport_only" }`，并使用 `authRef: "env://unused"`。

## 8. 确认与最终写入

推荐业务写入流程：

1. Agent 通过 Provider 工具产生 proposal / ask。
2. Waggle 记录 confirmation 和 evidence。
3. Product UI 展示业务确认卡。
4. 用户批准或拒绝。
5. Product Backend 根据确认结果执行最终业务写入。
6. Product Backend 将执行结果写入产品数据库，并通过 callback / evidence 链路回传 Waggle。

不要让 Agent 或 Waggle 直接写产品业务数据库。

## 9. 验收清单

- Control Plane `http://127.0.0.1:8787/waggle/v1/health` 返回 `status: ok`。
- `doctor` 返回兼容状态正常。
- Desktop / 产品能通过 SDK 创建或复用 Project。
- 产品消息能创建 Run，并有稳定 `idempotencyKey`。
- RunEvent 能进入 UI。
- 确认请求能展示并提交决定。
- Evidence 能按 `runId` 拉取。
- Product Provider `/health` 可访问。
- Product Provider 工具调用只通过 Waggle Tool Proxy 进入。
- PostgreSQL 端口与 Control Plane 端口未与宿主其他服务冲突。
- 产品后端保留业务数据和最终写入所有权。
