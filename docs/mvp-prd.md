# Waggle MVP PRD v1.0

> 文档类型：Product Requirements Document / MVP Production PRD  
> 当前口径：RunPermissionBoundary 收敛版  
> 工程基线：当前仓库必须以本文作为 MVP 框架、API、Schema、数据模型、测试与生产计划的对齐目标。

## 0. MVP 定义

Waggle MVP 是 CrewBeeLab 面向 Agent-native 产品的生产级 Agent Harness / Agent Control Plane。它不是聊天后端、模型代理、PI/OpenCode/OpenClaw 包装层或业务 CRUD 后端，而是提供可治理、可审计、可私有化部署、可多产品复用的 Agent 运行控制面。

MVP 必须证明并交付五件事：

1. 能装载一个可发布的 `AgentPackage`。
2. 能创建和管理 `AgentSession` 与 `AgentRun`。
3. 能为每次 `AgentRun` 编译 `RunPermissionBoundary`。
4. 能让所有 tool call 经过 Tool Proxy、权限校验、确认门禁、幂等控制、审计与 trace。
5. 能把消息、事件、提案、artifact 或业务效果安全返回给产品侧，由产品侧完成用户确认和最终业务写入。

## 1. 命名冻结

正式产品概念、API、Schema、数据库、Dev Console 与实现命名统一使用 `RunPermissionBoundary`。历史 execution-boundary / token 口径只允许作为迁移期 compatibility alias，不进入新 API、新数据库、新示例或当前实现骨架。

可携带或跨服务校验场景必须表达为：

- signed `RunPermissionBoundary`
- portable `RunPermissionBoundary`
- remotely verifiable `RunPermissionBoundary`

## 2. 产品边界

Product Backend 永远拥有业务数据库、业务实体生命周期、最终业务写入、用户确认、业务规则和面向用户的产品体验。

Waggle 拥有 Agent 运行治理、AgentPackage 装载、AgentSession / AgentRun、RunPermissionBoundary、Tool Registry / Tool Proxy / Permission Guard、Context Packager、Memory Policy、Runtime Adapter、Trace / Audit、Eval / Release 和 Developer Console 管理面。

## 3. MVP P0 范围

| 功能域 | P0 要求 |
| --- | --- |
| ProductIntegration | 注册、校验、版本、工具命名空间、服务认证、回调、上下文、确认协议、数据边界 |
| AgentPackage Registry | CAP 最小源格式接收、编译/转换、bundle 校验、发布、回滚 |
| Tool Registry | ToolDefinition、schema、risk/effect、confirmationRequired、idempotencyRequired |
| AgentSession | 创建、读取、关闭、压缩、SessionWorld resolve |
| AgentRun | 创建、取消、状态机、事件流、结果回调、幂等 key |
| RunPermissionBoundary | 编译、存储、验证、过期、签名可选、explain、viewer |
| Tool Proxy | schema 校验、边界校验、权限决策、确认门禁、幂等、限流、凭证注入、结果脱敏、trace/audit |
| RunnerWorker Pool | product_api 长期 worker、调度器、health、session affinity |
| Runtime Adapter | PiCoreAdapter 生产、PiCodingSdkAdapter dev、Mock runtime eval |
| Trace / Audit | run trace、tool trace、permission decision、business effect、redaction、audit export |
| Dev Console | runs、traces、tools、packages、RunPermissionBoundary、permission explain、sandbox explain、worker health |
| Observability | metrics、logs、alerts、health checks、diagnostics export |

## 4. 不可妥协安全要求

- Agent 不能直接访问数据库。
- Agent 不能直接访问 service credential。
- Agent 不能绕过 Tool Proxy。
- Agent 不能绕过用户确认。
- Agent 不能修改自己的 Package 或权限。
- Agent 不能默认拥有 shell、任意文件读写或任意网络。
- 所有高影响行为必须可追踪、可解释、可审计。
- 任何权限无法验证时必须 fail closed。

## 5. Canonical API surface

所有产品级 API 使用 `/waggle/v1`，AgentPackage registry 的 canonical path 是 `/packages`，不是历史或描述性别名。

```http
POST   /waggle/v1/product-integrations
GET    /waggle/v1/product-integrations
GET    /waggle/v1/product-integrations/{productId}
PATCH  /waggle/v1/product-integrations/{productId}
POST   /waggle/v1/product-integrations/{productId}/verify
GET    /waggle/v1/product-integrations/{productId}/tools
POST   /waggle/v1/product-integrations/{productId}/disable

POST   /waggle/v1/packages
GET    /waggle/v1/packages
GET    /waggle/v1/packages/{packageId}
POST   /waggle/v1/packages/{packageId}/versions
POST   /waggle/v1/packages/{packageId}/versions/{version}/validate
POST   /waggle/v1/packages/{packageId}/versions/{version}/eval
POST   /waggle/v1/packages/{packageId}/versions/{version}/release
POST   /waggle/v1/packages/{packageId}/versions/{version}/rollback
POST   /waggle/v1/packages/{packageId}/versions/{version}/deprecate

POST   /waggle/v1/sessions
GET    /waggle/v1/sessions/{sessionId}
PATCH  /waggle/v1/sessions/{sessionId}
GET    /waggle/v1/sessions/{sessionId}/messages
GET    /waggle/v1/sessions/{sessionId}/summary
GET    /waggle/v1/sessions/{sessionId}/environment
GET    /waggle/v1/sessions/{sessionId}/runs
GET    /waggle/v1/sessions/{sessionId}/session-world
POST   /waggle/v1/sessions/{sessionId}/runs
POST   /waggle/v1/sessions/{sessionId}/compact
POST   /waggle/v1/sessions/{sessionId}/close

GET    /waggle/v1/runs/{runId}
POST   /waggle/v1/runs/{runId}/cancel
GET    /waggle/v1/runs/{runId}/events
GET    /waggle/v1/runs/{runId}/trace
GET    /waggle/v1/runs/{runId}/audit
GET    /waggle/v1/runs/{runId}/tool-calls
GET    /waggle/v1/runs/{runId}/permission-decisions
GET    /waggle/v1/runs/{runId}/run-permission-boundary
POST   /waggle/v1/runs/{runId}/confirmations

GET    /waggle/v1/tools
GET    /waggle/v1/tools/{toolName}
POST   /waggle/v1/tools/validate
POST   /waggle/v1/tools/explain-permission

POST   /waggle/v1/dev/explain/permission
POST   /waggle/v1/dev/explain/sandbox
POST   /waggle/v1/dev/explain/scheduler
POST   /waggle/v1/dev/explain/session-world
POST   /waggle/v1/dev/explain/run-permission-boundary

GET    /waggle/v1/worker-pools
GET    /waggle/v1/worker-pools/{poolId}
GET    /waggle/v1/workers
GET    /waggle/v1/workers/{workerId}
GET    /waggle/v1/runtime-adapters
GET    /waggle/v1/runtime-adapters/{adapterId}/health
```

## 6. Canonical AgentRun lifecycle

```text
created
session_resolved
package_loaded
permission_boundary_compiled
context_packed
worker_scheduled
running
waiting_for_tool
waiting_for_confirmation
succeeded
failed
cancelled
expired
```

`AgentRun` 必须属于 `AgentSession`；RunRequest 不包含 `agentId` / `mode`；Run 使用 `session.packageRef`；每个 Run 必须完成 RunPermissionBoundary 编译后才可调度 worker。

## 7. P0 数据模型目标

MVP 生产模型必须覆盖以下表族；当前仓库可先以 contract skeleton、repository contract 或 migration scaffold 逐步实现，但文档、测试和 diagnostics 必须保持同一口径。

```text
product_integrations
product_integration_versions
agent_packages
agent_package_versions
agent_package_bundles
agent_package_validation_results
agent_package_eval_results
agent_package_releases
tools
tool_versions
tool_registry_entries
agent_sessions
agent_session_messages
agent_session_summaries
agent_session_context_refs
agent_runs
run_inputs
run_permission_boundaries
execution_environments
sandbox_profiles
sandbox_instances
native_runtime_sessions
worker_pools
runner_workers
worker_assignments
tool_calls
permission_decisions
confirmation_requests
business_effect_proposals
business_effect_records
run_events
trace_events
audit_records
memory_records
memory_proposals
callback_deliveries
idempotency_keys
rate_limit_counters
model_requests
runtime_adapter_events
diagnostic_exports
```

## 8. MVP milestones

- M0 Contracts First
- M1 Registry 与 Package Runtime
- M2 Session / Run / Boundary
- M3 Tool Proxy 与 Product Tool Provider
- M4 RunnerWorker 与 Runtime PI
- M5 Trace / Audit / Dev Console
- M6 first product integration vertical slice
- M7 Production Hardening

## 9. 成功指标

- 100% run 编译 RunPermissionBoundary。
- 100% tool call 经过 Tool Proxy。
- 100% permission decision 写入 audit。
- 0 起 Agent 直接访问产品数据库或 service credential。
- 0 起 bypass Tool Proxy 的工具调用。
- Dev Console 可解释 95% 以上 run failure root cause。

## 10. 最终原则

**Waggle 不让 Agent 拥有系统；Waggle 让系统安全地拥有 Agent。**
