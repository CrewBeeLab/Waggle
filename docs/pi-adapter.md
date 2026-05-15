# PI Runtime Adapter

PI is BeeLoop's first runtime adapter. PI executes the model/tool-calling loop; BeeLoop still owns run lifecycle, permissions, Tool Registry, Package Registry, Memory, Trace, Sandbox, Model Gateway, Proposal/Eval/Release, and product write boundaries.

## Production adapter requirements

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

## Current implementation status

The current repository contains a contract skeleton only. `packages/runtime-pi` now defines the PI adapter seams and safety plans, but it does not import or invoke `@earendil-works/pi-coding-agent` yet.

Current files:

```text
packages/runtime-pi/src/
  pi-runtime-adapter.ts
  pi-session-factory.ts
  pi-tool-factory.ts
  pi-event-bridge.ts
  pi-resource-loader.ts
  pi-settings.ts
  pi-model-gateway.ts
  pi-error-map.ts
  pi-adapter.ts
  pi-session-manager.ts
  pi-tool-bridge.ts
```

The safety invariants encoded in source, config, tests, and diagnostics are:

- tool-enabled runs use `noTools: "builtin"` with exact BeeLoop custom tool names;
- no-tool runs use `noTools: "all"`;
- PI built-in tools `read`, `bash`, `edit`, `write`, `grep`, `find`, `ls` are denied for PlanBeeAgent;
- active tool names come from BeeLoop capability/tool policy, not PI discovery;
- `RuntimeToolExecutor.execute` is the only tool execution path;
- locked BeeLoop resource loader is required;
- `SessionManager.inMemory` and `SettingsManager.inMemory` are required;
- raw model provider keys are not available to the runner;
- PI session execution remains inside sandbox `cwd` and `agentDir`.
