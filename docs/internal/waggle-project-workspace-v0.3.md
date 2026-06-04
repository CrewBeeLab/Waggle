# Waggle Project / Workspace 极简框架与实现设计 v0.3

> 文档类型：Project / Workspace 产品定义、架构框架与最小工程实现方案
> 当前状态：已对齐最新 Project-first 设计；代码侧已接通 Project API、Project -> Workspace 解析、Project run、RunWorkspaceView、runtime workspace view 输入与 evidence 主链
> 版本结论：**Project 对外，Workspace 对内；MVP 先做 Project + 内部 Workspace + Tool Proxy + Workspace Guard + staged write / diff / revert，不默认引入 Docker / Kubernetes sandbox。**

## 1. 最终定义

外部系统拥有业务语义；Project 是 Waggle 对外暴露的工作单元；Workspace 是 Waggle 内部为 Project 管理的执行空间。外部产品只需要创建或引用 Project，并请求某个 AgentPackage 在 Project 上执行任务；Waggle 负责在内部创建 Workspace、管理文件、制品、记忆、scratch、RunWorkspaceView、RunPermissionBoundary、Tool Proxy、Trace 与 Audit。

```mermaid
flowchart TD
  External["External System / User Mental Model"] --> Project["Project"]
  Project --> Workspace["Internal Workspace"]
  Workspace --> View["RunWorkspaceView"]
  Project --> Package["AgentPackage"]
  Project --> Session["AgentSession"]
  Session --> Run["AgentRun"]
  Run --> Boundary["RunPermissionBoundary"]
  Run --> ToolProxy["Tool Proxy"]
  ToolProxy --> Guard["Workspace Guard"]
  ToolProxy --> Evidence["Trace / Audit / Artifact / Diff"]
```

强约束：

- 外部产品默认不感知 `workspaceId`。
- Waggle 不建模 Honeydo、FeatureArea、BusinessDomain 或 ProductIntegration 上级业务树。
- 一个 Project 可运行多个 AgentPackage；共享策略由 ProjectPolicy 决定。
- Runtime Adapter、LLM、AgentPackage 不直接读写文件或执行 shell。
- 所有 workspace 行动必须走 Tool Proxy + Workspace Guard。
- Sandbox 是高风险扩展层，不是 Workspace 的前置条件。

## 2. 当前仓库对齐状态

当前代码已经具备 Control Plane、protocol、core、runtime-pi、runner、SDK 的主骨架，并已经有 AgentSession、AgentRun、RunPermissionBoundary、RuntimeToolExecutor、Trace/Audit 主链。Project-first 主链已接通到 Control Plane：外部可创建或 upsert Project，Project 会解析或创建默认 Workspace，Project run 会创建或复用 AgentSession、创建 AgentRun、持久化 RunWorkspaceView，并在 trace/audit/runtime input 中携带 workspace view evidence。

本次对齐引入并接通的最小实现：

- `packages/protocol/src/project.ts`：ProjectRecord、ProjectPolicy、ProjectSource、AgentPackageBinding、ProjectRunRef。
- `packages/protocol/src/workspace.ts`：WorkspaceRecord、WorkspacePolicy、RunWorkspaceView、WorkspaceSnapshot、WorkspaceFileOperation。
- `apps/control-plane/src/http/project-http-routes.ts`：`/projects`、`/projects:upsert`、`/projects/{projectId}/runs`、`/runs` 与 internal workspace debug endpoints。
- `packages/core/src/projects`：ProjectService 与 externalRef 幂等 upsert。
- `packages/core/src/workspaces`：WorkspaceManager、default Workspace 创建、RunWorkspaceView 创建、PathGuard。
- `packages/core/src/storage`：新增 projects/workspaces/run workspace views/snapshots/file operations 仓储 seams。
- `RunRequest`、`AgentSessionRecord`、`AgentRunRecord` 增加 project-first 字段；Project run 不要求外部传 `workspaceId`，内部由 ProjectWorkspaceResolver 解析。

## 3. 对外模型

外部系统只需要理解四类对象：

| 对象 | 外部含义 | Waggle 责任 |
| --- | --- | --- |
| Project | 要让 Agent 工作的项目、空间、case、repo 或部署 | 建立治理与内部 Workspace |
| AgentPackage | 要运行的 Agent 能力 | 声明工具、上下文、权限与输出契约 |
| Run | 一次受控执行请求 | 编译边界、执行 runloop、输出 evidence |
| Result/Event/Confirmation | 执行结果、事件、确认 | 可解释、可审计、可回放 |

```http
POST /waggle/v1/projects
POST /waggle/v1/projects:upsert
POST /waggle/v1/projects/{projectId}/runs
POST /waggle/v1/runs
GET  /waggle/v1/projects/{projectId}/artifacts
GET  /waggle/v1/projects/{projectId}/confirmations
```

普通外部响应不暴露 `workspaceId`。Dev Console / Admin / Debug 可以通过 internal endpoint 查看 Project 到 Workspace 的映射。

## 4. 内部模型

MVP 默认关系是 `Project 1 -> 1 Workspace(project_home)`。未来可扩展为 Project 下多个 Workspace，例如 artifact_space、memory_space、sandbox_overlay、eval_workspace、archived_snapshot。

```mermaid
flowchart TD
  Project["ProjectRecord"] --> Policy["ProjectPolicy"]
  Project --> Workspace["WorkspaceRecord: project_home"]
  Project --> Bindings["AgentPackageBinding"]
  Workspace --> Memory["MemorySpace"]
  Workspace --> Artifacts["ArtifactSpace"]
  Workspace --> Runs["AgentRun"]
  Runs --> View["RunWorkspaceView"]
  Runs --> Boundary["RunPermissionBoundary"]
  Runs --> Ops["WorkspaceFileOperation"]
```

核心类型已落在 protocol 层：

```ts
export interface ProjectRecord {
  readonly id: string;
  readonly displayName: string;
  readonly kind: ProjectKind;
  readonly status: "active" | "archived" | "deleted";
  readonly external?: ExternalProjectRef;
  readonly source?: ProjectSource;
  readonly defaultWorkspaceId?: string;
  readonly policy: ProjectPolicy;
  readonly createdAt: string;
  readonly updatedAt: string;
}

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

## 5. 实现框架

```mermaid
flowchart TD
  API["Project-first API"] --> ProjectSvc["ProjectService"]
  ProjectSvc --> Resolver["WorkspaceManager.resolveProjectWorkspace"]
  Resolver --> WorkspaceRepo["workspaces repository"]
  API --> RunSvc["AgentRun service"]
  RunSvc --> Boundary["RunPermissionBoundary compiler"]
  RunSvc --> View["WorkspaceManager.createRunWorkspaceView"]
  View --> Runtime["RuntimeAdapter"]
  Runtime --> ToolExec["RuntimeToolExecutor"]
  ToolExec --> Guard["PathGuard / SecretGuard / ShellGuard"]
  Guard --> Tools["Governed Workspace Tools"]
  ToolExec --> Evidence["Trace / Audit / FileOperation"]
```

已建立的最小 code seams：

- ProjectService：create、upsertByExternalRef、get、save、findByExternalRef。
- WorkspaceManager：resolveProjectWorkspace、createDefaultWorkspace、createRunWorkspaceView。
- PathGuard：拒绝空路径、null byte、绝对路径、path traversal、workspace escape、secret/denied globs、不可读写 glob。
- Repository seams：projects、projectAgentPackageBindings、workspaces、runWorkspaceViews、workspaceSnapshots、workspaceFileOperations。

后续实现应把旧 run/session creation 从 `productId + workspaceId` 输入迁移到 `projectId` 或 `project.externalRef`，再由 ProjectWorkspaceResolver 内部解析 workspace。

## 6. Workspace 工具 MVP

MVP 内建工具：

| Tool | 默认风险 | 行为 |
| --- | --- | --- |
| workspace.tree | low | 列出项目树，遵守 ignore/secret |
| workspace.read | low | 读取 workspace 内文件，secret deny，large file range read |
| workspace.search | low | 搜索 workspace，限制结果数 |
| workspace.glob | low | 文件模式匹配，返回相对路径 |
| workspace.patch | medium | patch-only 写入，默认 staged_write |
| workspace.diff | low | 展示本 run diff 与 changed files |
| workspace.artifact.create | low/medium | 写入 Project-scoped artifact |
| shell.exec | high | 默认 deny，仅 coding project + policy ask/allow |

Tool implementation 不应被 Runtime Adapter 直接调用，只能由 RuntimeToolExecutor / Tool Proxy 调用。

## 7. Run 生命周期

```mermaid
sequenceDiagram
  participant Client as Client
  participant API as Control Plane API
  participant ProjectSvc as ProjectService
  participant WorkspaceMgr as WorkspaceManager
  participant RunSvc as RunService
  participant Runtime as RuntimeAdapter
  participant ToolExec as RuntimeToolExecutor
  participant Guard as WorkspaceGuard
  participant Evidence as TraceAudit

  Client->>API: create run with projectId or project.externalRef
  API->>ProjectSvc: resolve or upsert ProjectRecord
  ProjectSvc->>WorkspaceMgr: resolve default WorkspaceRecord
  API->>RunSvc: create AgentSession / AgentRun
  RunSvc->>RunSvc: compile RunPermissionBoundary
  RunSvc->>WorkspaceMgr: create RunWorkspaceView
  RunSvc->>Runtime: execute runloop
  Runtime->>ToolExec: governed tool call
  ToolExec->>Guard: validate scope and path policy
  ToolExec->>Evidence: write permission / file operation evidence
  Runtime->>API: result / artifact / confirmation
```

状态机目标：created、project_resolved、workspace_resolved、session_resolved、package_loaded、permission_boundary_compiled、workspace_view_created、context_packed、worker_scheduled、running、waiting_for_tool、waiting_for_confirmation、succeeded、failed、cancelled、expired。

MVP 可将 project/workspace resolve 状态先写入 trace，不必全部暴露给 public API。

## 8. 安全不变量

- 外部系统不需要传 workspaceId。
- Runtime Adapter 不直接读写文件。
- LLM 不直接调用 shell。
- 所有 workspace 工具调用必须走 Tool Proxy。
- 每次工具调用必须校验 run/session/project/workspace/package/actor/boundary 一致。
- Path Guard 必须 normalize + root containment check；真实文件访问前还需补 realpath/symlink escape 检查。
- external directory 默认拒绝。
- secrets 默认拒绝读取，且不进入模型上下文。
- write/delete/shell 默认不自动执行。
- destructive write 必须有 confirmation。
- run 开始前应记录 snapshot 或 touched-file before state。
- run 结束必须有 changed files / diff / artifact evidence。
- Sandbox 不能替代 Tool Proxy；sandbox 内工具仍必须走 Tool Proxy。

## 9. Sandbox 分层

MVP 普通 Project 不默认 Docker / Kubernetes sandbox。

```mermaid
flowchart TD
  Stage0["Stage 0: No Sandbox + Governed Workspace"] --> Stage1["Stage 1: Process Guard"]
  Stage1 --> Stage2["Stage 2: Git Worktree Sandbox"]
  Stage2 --> Stage3["Stage 3: Docker Sandbox"]
  Stage3 --> Stage4["Stage 4: Kubernetes Sandbox Job"]
```

必须启用 sandbox 的场景包括第三方不可信 AgentPackage、任意 shell/network、自动执行不可信代码、批量 eval、多租户云端 runner、package install/build script、用户上传潜在恶意文件。

## 10. Milestones

1. ProjectRecord / Project API：project create、upsert、get、SDK project client。
2. WorkspaceRecord / WorkspaceManager：default workspace、local_fs、managed/logical workspace、stateRoot layout。
3. RunWorkspaceView：runDir、scratchDir、artifactDir、patchDir、contextDir、RuntimeExecutionInput.workspace。
4. Workspace Guard + read/search/glob：PathGuard、SecretGuard、PermissionDecision。
5. Patch / Diff / Revert：snapshot、touched-file backup、diff evidence、confirmation branch。
6. Artifact / Memory Project Scope：within_project 与 per_agent_package 策略。
7. Shell Guard Lite：command policy、timeout、output cap、env sanitize。
8. Sandbox Adapter Stage 1：process_guard / git_worktree skeleton。

## 11. 本版决定

保留：Project 一等对象、Workspace 内部执行对象、Project 1:1 default Workspace、一个 Project 多个 AgentPackage、RunWorkspaceView、Workspace Guard、staged_write、diff/revert、RunPermissionBoundary、Tool Proxy、Trace/Audit。

不作为 MVP 主路径：外部 workspaceId、ProductIntegration 作为核心上级对象、FeatureArea/BusinessDomain 核心模型、每个 AgentPackage 绑定一个 Workspace、每个 Run 创建完整 Workspace、普通 Project 默认 Docker/K8s sandbox、直接 read_write、任意 shell、任意 network、跨 Project memory、复杂多 workspace UI。

最终一句话：**Project 是外部产品和用户理解的工作单元；Workspace 是 Waggle 内部执行 Project 的运行空间；AgentPackage 是进入 Project 的能力；AgentRun 是一次受控行动；RunPermissionBoundary 和 Tool Proxy 保证每一步都有边界、有证据、可确认、可审计。**
