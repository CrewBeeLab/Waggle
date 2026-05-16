# PI Runtime Adapter

PI is BeeLoop's first runtime family and first Runtime Adapter. PI executes runtime mechanics; BeeLoop still owns run lifecycle, permissions, Tool Registry, Package Registry, Memory, Context Packager, Trace/Audit, Sandbox, Model Gateway, Proposal/Eval/Release, product write boundaries, and user confirmation bridge.

BeeLoop uses a dual-layer PI adapter strategy:

```text
Production default: PiCoreAdapter      → @earendil-works/pi-agent-core
Debug/prototype:    PiCodingSdkAdapter → @earendil-works/pi-coding-agent
```

`PiCoreAdapter` is the mature production path because BeeLoop owns AgentContext, messages, tools, events, retry/resume, memory, trace, and sandbox lifecycle. `PiCodingSdkAdapter` is limited to local dev, debug, Developer Console playground, and prototype use.

## Production adapter requirements: PiCoreAdapter

The production path should call PI core loop APIs only after BeeLoop has built the durable runtime state:

```text
RuntimeRunInput
  → AgentContext
  → AgentTool[]
  → AgentLoopConfig
  → agentLoopContinue(context, config, event stream consumer)
  → AgentEvent → RuntimeEventSink
```

Current code only encodes this plan in `packages/runtime-pi/src/pi-core-adapter.ts`; it does not call PI core yet. The verified low-level PI core API name is `agentLoopContinue`; v0.2 pseudocode that references `Agent.prompt()` / `Agent.continue()` is an implementation option to verify against pinned `.d.ts` before real integration.

Production durable-turn rules:

- BeeLoop persists `message_end` as durable messages.
- BeeLoop persists `tool_execution_*` as tool trace events.
- BeeLoop persists `turn_end` summaries.
- Retry/resume rebuilds context from BeeLoop durable logs, not PI session JSONL.
- Tool preflight hooks are advisory/early reject; `RuntimeToolExecutor.execute` is authoritative.

## Debug adapter requirements: PiCodingSdkAdapter

Tool-enabled runs must use PI custom tools only:

```ts
createAgentSession({
  cwd: sandbox.cwd,
  agentDir: sandbox.agentDir,
  noTools: "builtin",
  tools: exactBeeLoopCustomToolNames,
  customTools: beeloopGeneratedCustomTools,
  sessionManager: SessionManager.inMemory(sandbox.cwd),
  settingsManager: SettingsManager.inMemory(beeloopPiSettings),
  resourceLoader: lockedBeeLoopResourceLoader,
  modelRegistry: beeloopModelGatewayRegistry,
  authStorage: beeloopModelGatewayAuthStorage
})
```

No-tool runs use:

```ts
createAgentSession({
  noTools: "all",
  tools: [],
  customTools: [],
  sessionManager: SessionManager.inMemory(sandbox.cwd),
  settingsManager: SettingsManager.inMemory(beeloopPiSettings),
  resourceLoader: lockedBeeLoopResourceLoader
})
```

BeeLoop production must not use PI default tool discovery, default project/global resource discovery, untrusted extensions, project/global skills, project/global prompts, project/global settings, PI packages, hot reload, or active tool mutation by the Agent.

## v0.2 aligned framework files

```text
packages/core/src/runtime/runtime-adapter.ts

packages/runtime-pi/src/
  types.ts
  pi-core-adapter.ts
  pi-coding-sdk-adapter.ts
  pi-runtime-adapter.ts
  pi-tool-bridge.ts
  pi-event-bridge.ts
  pi-message-bridge.ts
  pi-model-bridge.ts
  pi-errors.ts

apps/runner/src/
  run-pi-core.ts
  run-pi-coding-sdk.ts
  emit-run-event.ts
  shutdown.ts
```

## Current implementation status

The current repository contains a contract skeleton only. `packages/runtime-pi` now declares and imports `@earendil-works/pi-agent-core`, `@earendil-works/pi-coding-agent`, and `@earendil-works/pi-ai` as real API anchors, but it still does not invoke PI core loops or coding-agent sessions.

The pinned PI package baseline is `0.74.0` for all three PI packages. These imports are allowed only under `packages/runtime-pi`; `packages/sdk` and `packages/core` must remain PI-free.

Current files:

```text
packages/runtime-pi/src/
  pi-core-adapter.ts
  pi-coding-sdk-adapter.ts
  pi-runtime-adapter.ts
  pi-message-bridge.ts
  pi-session-factory.ts
  pi-tool-factory.ts
  pi-event-bridge.ts
  pi-resource-loader.ts
  pi-settings.ts
  pi-model-bridge.ts
  pi-model-gateway.ts
  pi-errors.ts
  pi-error-map.ts
  pi-adapter.ts
  pi-session-manager.ts
  pi-tool-bridge.ts
  types.ts
```

The safety invariants encoded in source, config, tests, and diagnostics are:

- production default is `pi-core`, not `pi-coding-sdk`;
- coding SDK tool-enabled runs use `noTools: "builtin"` with exact BeeLoop custom tool names;
- coding SDK no-tool runs use `noTools: "all"`;
- PI built-in tools `read`, `bash`, `edit`, `write`, `grep`, `find`, `ls` are denied for PlanBeeAgent;
- active tool names come from BeeLoop capability/tool policy, not PI discovery;
- `RuntimeToolExecutor.execute` is the only tool execution path;
- `RuntimeEventSink` is the trace/callback event boundary;
- `message_end`/tool/turn events persist in BeeLoop durable logs;
- locked BeeLoop resource loader is required;
- `SessionManager.inMemory` and `SettingsManager.inMemory` are required;
- raw model provider keys are not available to the runner;
- PI session execution remains inside sandbox `cwd` and `agentDir`.
- PI project settings, session file persistence, auth files, packages, hot reload, and active tool mutation are disabled.
