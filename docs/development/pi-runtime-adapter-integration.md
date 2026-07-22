# PI Runtime Adapter Integration

PI is Waggle's first runtime substrate, not the control plane. Waggle owns messages, context packing, tool governance, permission decisions, event/trace/audit boundaries, retry/resume decisions, sandbox assumptions, model gateway access, and package release governance.

The adapter contract requires no built-in PI tools, no extension discovery, no raw model key exposure, no direct Product Tool Provider calls, and full event/tool/message mapping into Waggle runtime abstractions.

Waggle should not be a wrapper around PI: PI executes the agent loop, while Waggle keeps the product-facing control boundary. Tool calls must flow through `RuntimeToolExecutor.execute`, and runner environments keep `PI_BUILTIN_TOOLS_ENABLED=false` so PI built-ins cannot bypass Waggle permission and audit contracts.

## Required production implementation

The adapter now has a local executable `PiCoreAdapter.execute()` path through `@earendil-works/pi-agent-core` and a Model Gateway resolver that can bind PI to real provider models. The reviewed Windows/Docker development default is `providerId: "zai"`, `model: "glm-5.2"`, `baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4"`, with credential resolution through a non-secret env credential ref such as `ZAI_API_KEY`. The runtime Catalog retains the upstream global metadata endpoint and must not be rewritten by this deployment override.

1. `PiCoreAdapter` must keep invoking the real PI core agent loop for run execution. It must not regress to `createExecutionPlan()`-only or `executesPiCore: false` planning state.
2. PI message, tool, model, and event streams must be translated into Waggle-owned records: `RunEvent`, `RunTraceEvent`, `ToolCall`, `PermissionDecision`, and audit records.
3. PI tool calls must be bridged only through `RuntimeToolExecutor.execute`; PI built-ins, extension discovery, shell/file/network defaults, and direct Product Tool Provider calls remain disabled unless a future RunPermissionBoundary explicitly allows a governed tool path.
4. Abort, timeout, failure, retry, and resume behavior must be owned by Waggle run lifecycle state, not by PI local session files.

## Run watchdog and lease recovery

`LocalRunExecutionService` enforces terminal convergence independently of adapter cooperation:

- the hard Run deadline is `Project.policy.maxRunDurationSeconds`, with a 900 second fallback;
- the no-progress deadline is 120 seconds and is refreshed after a runtime event is durably persisted; an explicit `waiting_for_confirmation` state is exempt while the Project hard deadline continues to apply;
- reaching either deadline aborts the adapter on a best-effort basis, but Waggle does not wait for adapter cleanup before persisting `run.expired`;
- provider exceptions such as socket resets become a retryable `run.failed` instead of leaving an HTTP request as the only failure record;
- active worker leases are renewed while execution is alive, and an expired lease without an in-process owner is reaped to the same canonical `expired` state;
- late events from an abandoned adapter are ignored after the Run becomes terminal.

Terminalization updates the Run, queue, lease, worker heartbeat, Session summary/history, trace, audit, callback/outbox, SSE replay source, and evidence from one lifecycle operation. Partial message and tool evidence remains available. A denied tool result returns to the agent loop normally; if the loop then becomes silent, the no-progress deadline still applies.

## Required model gateway implementation

Waggle's model selection and credential path now has the first executable slice:

1. Control Plane config defines a default Waggle model provider/model for direct Waggle agent usage and can be overridden by `WAGGLE_MODEL_PROVIDER_ID`, `WAGGLE_MODEL_ID`, `WAGGLE_MODEL_BASE_URL`, `WAGGLE_MODEL_CREDENTIAL_ENV`, and `WAGGLE_MODEL_THINKING_LEVEL`.
2. `AgentRun` creation accepts validated per-run model selection for product integrations that need product-specific model routing, such as Honeydo or another external product.
3. The Model Gateway resolves credentials from non-secret refs. The current executable resolver supports env refs; secret-store and product-integration refs are explicit next hardening steps. Raw provider API keys must never be exposed to AgentPackage code, model context, trace payloads, or the public SDK, and run-create parsing rejects raw key fields.
4. The PI model bridge binds the resolved model config into PI SDK calls while preserving Waggle trace/audit and redaction boundaries.
5. Persisted `RunModelSurface.settings` are executable input, not audit-only metadata. AgentPackage settings are merged first and per-run settings override them; `temperature`, bounded `maxOutputTokens`, and `reasoningEffort` are forwarded to PI. A Run reasoning setting overrides the legacy deployment thinking level.
6. PI `stopReason=length` is terminal failure `model_output_limit_reached` / `output_limit` with `retryable=false`; a truncated answer must never be projected as a successful assistant result. The built-in default assistant supplies medium reasoning and a 4096-token output budget unless the Run overrides those settings.

## Live BigModel runloop validation

During normal local iteration, live provider validation is enabled by default when a BigModel/ZAI credential is available through `ZAI_API_KEY` or an untracked `.local/zai_token` file at the workspace root. Regular `npm test` / `corepack pnpm --dir waggle check` will call the real API in that case. To run the live smoke test directly:

```bash
node --test test/piLiveBigModelRunloop.test.mjs
```

For offline CI or cost-controlled runs, explicitly skip live provider tests:

```bash
WAGGLE_SKIP_LIVE_BIGMODEL_TESTS=1 npm test
```

The live test exercises the real `PiCoreAdapter.execute()` loop with the default `zai` / `glm-5.2` model, submits system prompt plus packed context to the LLM, consumes streamed PI message events, and verifies loop completion. It also attempts a prompt-driven `sample.read` smoke path using only provider-supported `auto` tool choice semantics: Waggle sends candidate tools and instructs the model to call the governed tool, without unsupported OpenAI-style `required` or specific-function `tool_choice` values. When Z.ai accepts the tool request, the test verifies that the PI tool call routes through `RuntimeToolExecutor` with the active RunPermissionBoundary, the tool result returns to the PI loop, and the loop completes. Provider failures are reported explicitly rather than converted into a false pass. The binding uses the upstream `@earendil-works/pi-ai` GLM-5.2 model definition, including its Z.ai thinking and tool-stream compatibility metadata. Deterministic non-live tests cover AgentPackage setting compilation and RunPermissionBoundary allow/deny behavior; future hardening should extend toward OpenCode/PI-aligned loop semantics: context compaction, follow-up/steering messages, graceful termination, abort/resume, broader multi-turn continuation, and trace/audit completeness.
