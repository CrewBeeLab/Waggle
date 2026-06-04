# Waggle Project / Workspace 极简框架与实现设计 v0.4

> 文档类型：Project / Workspace 产品定义、架构框架与当前工程实现说明  
> 当前状态：Project-first public API 已接通；Workspace 为内部执行空间；最小真实 Workspace tools 已通过 Tool Proxy + Workspace Guard 执行  
> 版本结论：**Project 对外，Workspace 对内；外部产品保存 Waggle 返回的 `projectId`；普通外部 API 不暴露 `workspaceId`，但 Project 注册可明确 workspace path/source。**

---

## 1. 最终决策

Waggle Project / Workspace 收敛为三层：

```mermaid
flowchart TD
  External[External Product / SDK / CLI / Studio] --> Project[Project]
  Project --> Package[AgentPackage]
  Project --> Run[AgentRun]
  Run --> Result[Result / Event / Artifact / Confirmation]

  Project --> Workspace[Internal Workspace]
  Workspace --> View[RunWorkspaceView]
  View --> Tools[Workspace Tools]
  Tools --> Guard[Workspace Guard]
  Guard --> Evidence[Trace / Audit / FileOperation]
```

强约束：

- `projectId` 是 Waggle 生成的唯一 Project 标识；外部产品首次注册后负责保存。
- `displayName` 是展示名，不参与唯一性、数据库 join 或 run 解析。
- 不引入外部 project mapping；即使外部产品有自己的 project id，也由外部产品维护映射。
- `workspaceId`、`defaultWorkspaceId`、`workspaceViewId` 是内部执行 ID，普通 Project create/run 响应不暴露。
- Project 注册可以传 workspace source/path；不传则由 Waggle 自动分配 managed/logical workspace。
- Runtime Adapter、LLM、AgentPackage 不直接读写文件；所有 workspace 行动走 RuntimeToolExecutor / Tool Proxy / Workspace Guard。
- Sandbox 是高风险扩展层，不是普通 Project 的前置条件。

---

## 2. 核心定义

### 2.1 Project

Project 是外部产品和用户理解的工作单元。它可以是代码工程、任务空间、case、文档项目、研究项目或 Waggle 托管的逻辑空间。

外部产品只需要理解：

- `projectId`
- `displayName`
- 可选 workspace source/path
- 可运行的 `AgentPackage`
- run / result / artifact / confirmation

Project 不建模 Honeydo / FeatureArea / BusinessDomain / 外部业务对象。

### 2.2 Workspace

Workspace 是 Waggle 内部执行空间，负责 root/source、state、scratch、artifact、patch、context、path policy、secret policy 和 evidence。

MVP 默认：

- `Project 1 -> 1 Workspace(project_home)`
- `local_fs` / `logical` / `object_store` 基线
- `staged_write` 默认访问模式

### 2.3 RunWorkspaceView

RunWorkspaceView 是一次 AgentRun 可见的 run-scoped workspace 视图。它包含：

- workspace root/cwd
- runDir
- scratchDir
- artifactDir
- patchDir
- contextDir
- accessMode / overlayMode / policyHash

### 2.4 RunPermissionBoundary

RunPermissionBoundary 是每次 AgentRun 的最小权限边界。它约束 tool、path、shell、network、artifact、memory、confirmation，并被 Tool Proxy 强制执行。

---

## 3. 当前已实现能力

### 3.1 Public Project API

已实现：

```http
POST /waggle/v1/projects
GET  /waggle/v1/projects/:projectId
POST /waggle/v1/projects/:projectId/runs
POST /waggle/v1/runs
```

未作为 public 主路径：

- upsert-style Project route
- external project mapping
- 外部传入 `workspaceId`

### 3.2 Internal Workspace Debug API

已实现，仅供 Dev Console / Admin / Debug：

```http
GET /waggle/internal/v1/projects/:projectId/workspaces
GET /waggle/internal/v1/workspaces/:workspaceId
GET /waggle/internal/v1/runs/:runId/workspace-view
```

这些接口可以暴露内部 `workspaceId`，但普通外部产品不依赖它们。

### 3.3 Workspace resolution

已实现：

- Project 创建时生成 `projectId`。
- Project 创建后解析或创建 default Workspace。
- `local_fs` workspace 校验 rootPath 并记录 canonicalRoot。
- 未传 workspace source 时，创建 Waggle-managed logical workspace stateRoot。
- Project run 创建 `RunWorkspaceView`，并将 workspace view evidence 写入 trace/audit/runtime input。

### 3.4 Workspace tools

已实现为 `waggle_builtin` 工具，经 RuntimeToolExecutor 执行：

- `workspace.tree`
- `workspace.read`
- `workspace.glob`
- `workspace.search`
- `workspace.artifact.create`

工具执行路径：

```mermaid
flowchart LR
  RuntimeAdapter[Runtime Adapter] --> Executor[RuntimeToolExecutor]
  Executor --> Permission[Permission Guard]
  Permission --> ToolProxy[Tool Proxy]
  ToolProxy --> WorkspaceTool[WorkspaceToolService]
  WorkspaceTool --> Guard[Workspace Guard / Path Guard]
  Guard --> FS[Workspace FS / Artifact Dir]
  WorkspaceTool --> FileOps[WorkspaceFileOperation]
  ToolProxy --> Trace[Trace / Audit]
```

### 3.5 Evidence

已实现：

- `run.workspace_view_created` trace event
- workspace tool call trace/audit
- `WorkspaceFileOperation` records for tree/read/search/glob/artifact
- denied secret path evidence
- artifact content hash evidence

---

## 4. Public API contract

### 4.1 Create Project

```http
POST /waggle/v1/projects
```

Coding/local project：

```json
{
  "displayName": "waggle repo",
  "kind": "coding_project",
  "workspace": {
    "source": {
      "type": "local_fs",
      "rootPath": "/Users/yong/dev/waggle"
    }
  }
}
```

Managed/logical project：

```json
{
  "displayName": "Yong task space",
  "kind": "managed_project"
}
```

Public response：

```json
{
  "project": {
    "projectId": "prj_...",
    "displayName": "waggle repo",
    "kind": "coding_project",
    "status": "active",
    "workspace": {
      "source": { "type": "local_fs", "rootPath": "/Users/yong/dev/waggle" },
      "rootUri": "file:///Users/yong/dev/waggle",
      "rootPath": "/Users/yong/dev/waggle"
    }
  }
}
```

不返回：

- `workspaceId`
- `defaultWorkspaceId`
- `stateRoot`
- `workspaceViewId`

### 4.2 Create Project Run

Canonical path：

```http
POST /waggle/v1/projects/:projectId/runs
```

Body：

```json
{
  "agentPackageId": "sample.assistant",
  "actorRef": "user:yong",
  "input": { "task": "Summarize this project" },
  "idempotencyKey": "project-run-001"
}
```

Direct path：

```http
POST /waggle/v1/runs
```

Body 必须包含 Waggle `projectId`：

```json
{
  "projectId": "prj_...",
  "agentPackageId": "sample.assistant",
  "actorRef": "user:yong",
  "input": { "task": "Summarize this project" }
}
```

Public run response：

```json
{
  "runId": "run_...",
  "status": "worker_scheduled",
  "projectId": "prj_...",
  "workspace": {
    "rootUri": "file:///Users/yong/dev/waggle",
    "rootPath": "/Users/yong/dev/waggle",
    "cwdUri": "file:///Users/yong/dev/waggle",
    "scratchDir": ".../runs/run_.../scratch",
    "artifactDir": ".../runs/run_.../artifacts",
    "patchDir": ".../runs/run_.../patches",
    "contextDir": ".../runs/run_.../context",
    "accessMode": "staged_write",
    "overlayMode": "staged_patch"
  }
}
```

不返回内部 ID：

- `workspaceId`
- `workspaceViewId`
- `defaultWorkspaceId`

---

## 5. 数据模型

### 5.1 ProjectRecord

```ts
export interface ProjectRecord {
  readonly id: string;
  readonly displayName: string;
  readonly kind: ProjectKind;
  readonly status: ProjectStatus;
  readonly source?: ProjectSource;
  readonly defaultWorkspaceId?: string;
  readonly policy: ProjectPolicy;
  readonly createdAt: string;
  readonly updatedAt: string;
}
```

`defaultWorkspaceId` 是内部字段，不进入普通 public Project view。

### 5.2 CreateProjectRequest

```ts
export interface CreateProjectRequest {
  readonly displayName: string;
  readonly kind?: ProjectKind;
  readonly workspace?: {
    readonly source?: ProjectSource;
  };
  readonly policy?: Partial<ProjectPolicy>;
}
```

### 5.3 CreateProjectRunRequest / RunRequest

```ts
export interface CreateProjectRunRequest {
  readonly projectId: string;
  readonly agentPackageId: string;
  readonly actorRef: string;
  readonly input: JsonObject;
  readonly contextRefs?: readonly string[];
  readonly requestedPermissions?: readonly JsonObject[];
  readonly callback?: {
    readonly onEvent?: string;
    readonly onResult?: string;
    readonly onBusinessEffectProposal?: string;
  };
  readonly external?: {
    readonly requestRef?: string;
    readonly featureArea?: string;
    readonly labels?: readonly string[];
  };
  readonly idempotencyKey?: string;
}
```

`RunRequest` 是 projectId-first public run contract，不包含 `productId/sessionId/workspaceId`。

### 5.4 WorkspaceRecord

```ts
export interface WorkspaceRecord {
  readonly id: string;
  readonly projectId: string;
  readonly role: "project_home" | "artifact_space" | "memory_space" | "scratch" | "sandbox_overlay";
  readonly backend: "local_fs" | "remote_fs" | "object_store" | "product_api" | "logical";
  readonly rootUri: string;
  readonly rootPath?: string;
  readonly canonicalRoot?: string;
  readonly stateRoot: string;
  readonly lifecycle: "persistent" | "session" | "run" | "ephemeral";
  readonly accessMode: "read_only" | "read_write" | "staged_write";
  readonly status: "active" | "locked" | "archived" | "deleted";
  readonly policy: WorkspacePolicy;
  readonly createdAt: string;
  readonly updatedAt: string;
}
```

### 5.5 WorkspacePolicy

MVP 默认：

- readable: `**/*`
- writable: `**/*` but staged by default
- denied: `.git/**`, `node_modules/**`, `dist/**`, `build/**`
- secret: `.env`, `.env.*`, `*.pem`, `*.key`, `**/secrets/**`
- external directory: deny
- shell: deny by default
- network: deny by default

---

## 6. Implementation framework

### 6.1 Protocol layer

`packages/protocol` owns public contracts:

- `ProjectRecord`
- `CreateProjectRequest`
- `CreateProjectRunRequest`
- projectId-first `RunRequest`
- `WorkspaceRecord`
- `RunWorkspaceView`
- `WorkspaceFileOperation`
- JSON Schema / Zod descriptors
- SDK client method signatures

### 6.2 Core projects

`packages/core/src/projects` owns:

- Project creation
- default policy merge
- `projectId` generation
- Project get/save

It does not maintain external product IDs.

### 6.3 Core workspaces

`packages/core/src/workspaces` owns:

- `WorkspaceManager`
- `PathGuard`
- `WorkspaceToolService`
- RunWorkspaceView creation
- workspace file operation evidence

### 6.4 Runtime / Tool Proxy

`WaggleRuntimeToolExecutor` owns the action boundary:

- loads run
- validates scope
- evaluates RunPermissionBoundary
- validates tool schema
- dispatches built-in `workspace.*` tools or product tool provider
- persists ToolCall, PermissionDecision, Trace, Audit, WorkspaceFileOperation

### 6.5 Control Plane

`apps/control-plane` owns:

- public project routes
- project run orchestration
- internal workspace debug routes
- service wiring

---

## 7. Workspace tools

### 7.1 `workspace.tree`

Lists files/directories under the workspace root or a guarded relative path.

Rules:

- path must stay under canonicalRoot
- ignore/deny/secret globs are enforced
- result count capped by `maxSearchResults`
- writes `WorkspaceFileOperation(operation="tree")`

### 7.2 `workspace.read`

Reads a text file.

Rules:

- file path must pass PathGuard
- secret files denied
- file size capped by `maxFileBytes`
- line range supported
- output includes `contentHash`
- trace/audit are redacted by normal Tool Proxy path

### 7.3 `workspace.glob`

Matches guarded workspace file paths.

Rules:

- only returns relative paths
- denied/secret/ignored files excluded
- count capped

### 7.4 `workspace.search`

Performs simple text search over guarded readable files.

Rules:

- no external directory search
- secret files excluded
- returns path/line/preview only
- count capped

### 7.5 `workspace.artifact.create`

Creates a run-scoped artifact under the `RunWorkspaceView.artifactDir`.

Rules:

- requires run workspace view
- content hash recorded
- artifact path is internal run artifact path
- writes `WorkspaceFileOperation(operation="artifact")`

---

## 8. Security invariants

Required invariants:

1. Public products do not supply `workspaceId`.
2. Runtime Adapter does not directly read/write workspace files.
3. Workspace tools execute only through RuntimeToolExecutor / Tool Proxy.
4. PathGuard rejects traversal, absolute path escape, denied globs and secret globs.
5. Secret files do not enter model context.
6. All tool calls produce ToolCall / PermissionDecision / Trace / Audit evidence.
7. Workspace file operations also produce WorkspaceFileOperation evidence.
8. Write/delete/shell remain outside MVP default path.
9. Sandbox does not replace Tool Proxy.

---

## 9. MVP vs extension

### Implemented MVP

- Project create/get
- projectId-first run creation
- internal WorkspaceRecord
- RunWorkspaceView
- local_fs/logical workspace layout
- PathGuard
- workspace.tree/read/glob/search/artifact.create
- WorkspaceFileOperation evidence
- public responses hide internal workspace IDs
- diagnostics/tests/typecheck/build coverage

### Next extensions

- `workspace.patch`
- `workspace.diff`
- touched-file snapshot/revert
- Project artifact list API
- Project confirmations API
- Git metadata snapshot
- ShellGuard lite
- optional git worktree / docker / k8s sandbox profiles

Extensions must preserve the same boundary: Project public, Workspace internal, Tool Proxy mandatory.

---

## 10. Verification contract

Before declaring completion, the following must pass:

```bash
npm run diagnostics
npm test
npm run typecheck
npm run build
```

The current implementation is tested for:

- Project creation returns `projectId`, not internal workspace IDs.
- Project run response hides `workspaceId/workspaceViewId`.
- internal debug endpoint can inspect workspace mapping.
- duplicate project run idempotency returns the same run/workspace view.
- conflicting idempotency key returns 409 before creating extra workspace view.
- workspace.read reads allowed files through Tool Proxy.
- workspace.read denies `.env` through Workspace Guard.
- workspace.search finds guarded file matches.
- workspace.artifact.create writes artifact evidence.
- WorkspaceFileOperation records are persisted.

---

## 11. Final architecture statement

**Project 是外部产品和用户理解的工作单元；Workspace 是 Waggle 内部执行 Project 的运行空间；`projectId` 是唯一外部标识；workspace path/source 可以在 Project 注册时明确；`workspaceId` 是内部执行 ID；所有 workspace 行动必须经过 Tool Proxy、Workspace Guard 和 RunPermissionBoundary，并产生可审计 evidence。**
