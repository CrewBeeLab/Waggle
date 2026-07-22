import { agentLoopContinue, runAgentLoop } from "@earendil-works/pi-agent-core";
import type { AgentContext, AgentEvent, AgentLoopConfig, AgentMessage, AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import { registerFauxProvider } from "@earendil-works/pi-ai/compat";
import type { Message, Model, TSchema } from "@earendil-works/pi-ai";
import type { JsonObject, RunTraceEvent, RuntimeExecutionInput, RuntimeExecutionResult, RuntimeMessage, RuntimeRunInput, RuntimeToolCallResult, ToolDefinition } from "@crewbeelab/waggle-protocol";
import { piEventBridgePlan, type PiEventBridgePlan } from "./pi-event-bridge.js";
import { createPiMessageBridgePlan, type PiMessageBridgePlan } from "./pi-message-bridge.js";
import { classifyPiModelRuntimeFailure } from "./pi-error-map.js";
import { createPiModelBridgePlan, type PiModelBridgePlan } from "./pi-model-bridge.js";
import { createEnvironmentPiModelGateway, type PiModelGateway, type PiModelGatewayResolvedModel } from "./pi-model-gateway.js";
import { formatRuntimeToolResultForModel, piToolBridgePlan, type PiToolBridgePlan } from "./pi-tool-bridge.js";

export interface PiCoreImportedTypes {
  readonly context: AgentContext;
  readonly message: AgentMessage;
  readonly tool: AgentTool;
  readonly event: AgentEvent;
  readonly config: AgentLoopConfig;
}

export const piCoreValueImports = {
  agentLoopContinue,
  runAgentLoop
} as const;

export const piCoreRealImportPlan = {
  packageName: "@earendil-works/pi-agent-core",
  valueImports: ["agentLoopContinue", "runAgentLoop"],
  typeImports: ["AgentContext", "AgentMessage", "AgentTool", "AgentLoopConfig", "AgentEvent"],
  executesPiCore: true
} as const;

export interface PiCoreAgentContextPlan {
  readonly contextType: "AgentContext";
  readonly messageOwner: "waggle_core";
  readonly messageCount: number;
  readonly contextSource: "RuntimeRunInput";
  readonly contextPackingOwner: "waggle_context_packager";
  readonly memoryOwner: "waggle_memory_service";
}

export interface PiCoreToolPlan {
  readonly toolType: "AgentTool";
  readonly activeToolNames: readonly string[];
  readonly toolRegistryOwner: "waggle_tool_registry";
  readonly executionPath: "RuntimeToolExecutor.execute";
  readonly permissionOwner: "waggle_permission_guard";
}

export interface PiCoreLoopPlan {
  readonly packageName: "@earendil-works/pi-agent-core";
  readonly api: "agentLoopContinue";
  readonly agentClass: "Agent";
  readonly statefulApiPlan: "Agent.prompt_or_continue_after_dts_verification";
  readonly context: "AgentContext";
  readonly config: "AgentLoopConfig";
  readonly messages: "AgentMessage[]";
  readonly tools: "AgentTool[]";
  readonly events: "AgentEvent";
  readonly eventStream: "EventStream<AgentEvent, AgentMessage[]>";
  readonly persistEvent: "RuntimeEventSink.emit";
  readonly durableRetryOwner: "waggle_run_runtime";
  readonly executesPiCore: boolean;
  readonly realImportPlan: typeof piCoreRealImportPlan;
}

export interface PiCoreInitialStatePlan {
  readonly systemPromptSource: "LoadedAgentPackageBundle.systemPrompt";
  readonly messagesSource: "PackedRunContext";
  readonly toolsSource: "ResolvedToolDefinition[]";
  readonly modelSource: "Waggle Model Gateway";
  readonly thinkingLevelSource: "ResolvedModelConfig";
}

export interface PiCoreHookPlan {
  readonly beforeToolCall: "early_reject_and_trace_preflight";
  readonly afterToolCall: "sanitize_and_trace_tool_result";
  readonly authoritativePermissionDecision: "RuntimeToolExecutor.execute";
  readonly shouldStopAfterTurnOwner: "waggle_run_runtime";
}

export interface PiCoreDurableTurnPlan {
  readonly messageEndPersistence: "append Waggle durable message event";
  readonly toolEventPersistence: "append Waggle tool trace event";
  readonly turnEndPersistence: "append turn summary";
  readonly resumeSource: "Waggle durable run_trace_events and agent_messages";
  readonly piSessionJsonlIsDurabilitySource: false;
}

export interface PiCoreAdapterExecutionPlan {
  readonly adapter: "pi-core";
  readonly layer: "core";
  readonly productionDefault: true;
  readonly runId: string;
  readonly agentContext: PiCoreAgentContextPlan;
  readonly initialState: PiCoreInitialStatePlan;
  readonly tools: PiCoreToolPlan;
  readonly toolBridge: PiToolBridgePlan;
  readonly messageBridge: PiMessageBridgePlan;
  readonly eventBridge: PiEventBridgePlan;
  readonly loop: PiCoreLoopPlan;
  readonly hooks: PiCoreHookPlan;
  readonly durableTurns: PiCoreDurableTurnPlan;
  readonly modelBridge: PiModelBridgePlan;
  readonly waggleOwnsLifecycle: true;
  readonly waggleOwnsMessages: true;
  readonly waggleOwnsRetryAndResume: true;
}

export interface PiCoreAdapterDepsPlan {
  readonly toolExecutor: "RuntimeToolExecutor";
  readonly eventSink: "RuntimeEventSink";
  readonly contextPackager: "Waggle Context Packager";
  readonly modelGateway: "Waggle Model Gateway";
  readonly modelGatewayClient?: PiModelGateway;
}

export class PiCoreAdapter {
  readonly id = "pi-core";
  readonly kind = "pi-core";
  readonly layer = "core";
  readonly productionDefault = true;
  private readonly modelGateway: PiModelGateway;

  constructor(readonly deps: PiCoreAdapterDepsPlan) {
    this.modelGateway = deps.modelGatewayClient ?? createEnvironmentPiModelGateway();
  }

  createExecutionPlan(input: RuntimeRunInput): PiCoreAdapterExecutionPlan {
    return {
      adapter: "pi-core",
      layer: "core",
      productionDefault: true,
      runId: input.runId,
      agentContext: {
        contextType: "AgentContext",
        messageOwner: "waggle_core",
        messageCount: input.contextMessages.length + 1,
        contextSource: "RuntimeRunInput",
        contextPackingOwner: "waggle_context_packager",
        memoryOwner: "waggle_memory_service"
      },
      initialState: {
        systemPromptSource: "LoadedAgentPackageBundle.systemPrompt",
        messagesSource: "PackedRunContext",
        toolsSource: "ResolvedToolDefinition[]",
        modelSource: "Waggle Model Gateway",
        thinkingLevelSource: "ResolvedModelConfig"
      },
      tools: {
        toolType: "AgentTool",
        activeToolNames: input.allowedTools.map((tool) => tool.name),
        toolRegistryOwner: "waggle_tool_registry",
        executionPath: "RuntimeToolExecutor.execute",
        permissionOwner: "waggle_permission_guard"
      },
      toolBridge: piToolBridgePlan,
      messageBridge: createPiMessageBridgePlan(input),
      eventBridge: piEventBridgePlan,
      loop: {
        packageName: "@earendil-works/pi-agent-core",
        api: "agentLoopContinue",
        agentClass: "Agent",
        statefulApiPlan: "Agent.prompt_or_continue_after_dts_verification",
        context: "AgentContext",
        config: "AgentLoopConfig",
        messages: "AgentMessage[]",
        tools: "AgentTool[]",
        events: "AgentEvent",
        eventStream: "EventStream<AgentEvent, AgentMessage[]>",
        persistEvent: "RuntimeEventSink.emit",
        durableRetryOwner: "waggle_run_runtime",
        executesPiCore: true,
        realImportPlan: piCoreRealImportPlan
      },
      hooks: {
        beforeToolCall: "early_reject_and_trace_preflight",
        afterToolCall: "sanitize_and_trace_tool_result",
        authoritativePermissionDecision: "RuntimeToolExecutor.execute",
        shouldStopAfterTurnOwner: "waggle_run_runtime"
      },
      durableTurns: {
        messageEndPersistence: "append Waggle durable message event",
        toolEventPersistence: "append Waggle tool trace event",
        turnEndPersistence: "append turn summary",
        resumeSource: "Waggle durable run_trace_events and agent_messages",
        piSessionJsonlIsDurabilitySource: false
      },
      modelBridge: createPiModelBridgePlan(input.model),
      waggleOwnsLifecycle: true,
      waggleOwnsMessages: true,
      waggleOwnsRetryAndResume: true
    };
  }

  async execute(input: RuntimeExecutionInput): Promise<RuntimeExecutionResult> {
    let modelBinding: PiCoreModelBinding | undefined;
    try {
      modelBinding = await this.resolveModelBinding(input);
      const context: AgentContext = {
        systemPrompt: input.systemPrompt,
        messages: input.contextMessages.map((message) => toPiMessage(message, input)),
        tools: input.allowedTools.map((tool) => createPiTool(tool, input))
      };
      const prompt: AgentMessage = {
        role: "user",
        content: input.prompt,
        timestamp: Date.now()
      };
      let eventSequence = 0;
      const newMessages = await runAgentLoop([prompt], context, createPiAgentLoopConfig(input, modelBinding), async (event) => {
        eventSequence += 1;
        await input.eventSink.emit(toWaggleTraceEvent(input.runId, event, eventSequence));
      }, input.abortSignal);
      const terminalFailure = extractTerminalAssistantFailure(newMessages);
      if (terminalFailure !== undefined) {
        const failure = classifyPiModelRuntimeFailure(terminalFailure.error);
        return {
          runId: input.runId,
          status: terminalFailure.status,
          ...(terminalFailure.status === "failed" ? { failure, error: failure.message } : { error: sanitizeRuntimeError(terminalFailure.error) })
        };
      }
      const finalText = extractFinalAssistantText(newMessages) ?? `PI core loop completed run ${input.runId}.`;
      const usage = summarizeUsage(newMessages);
      return {
        runId: input.runId,
        status: "completed",
        finalText,
        ...(usage === undefined ? {} : { usage })
      };
    } catch (error) {
      if (input.abortSignal?.aborted === true) {
        return {
          runId: input.runId,
          status: "cancelled",
          error: sanitizeRuntimeError(error)
        };
      }
      const failure = classifyPiModelRuntimeFailure(error);
      return {
        runId: input.runId,
        status: "failed",
        failure,
        error: failure.message
      };
    } finally {
      modelBinding?.dispose();
    }
  }

  private async resolveModelBinding(input: RuntimeExecutionInput): Promise<PiCoreModelBinding> {
    const resolved = await this.modelGateway.resolve(input.model);
    if (resolved.mode === "local_faux") {
      return createLocalModelRegistration(input);
    }
    return {
      ...resolved,
      dispose: () => undefined
    };
  }
}

interface PiCoreModelBinding extends PiModelGatewayResolvedModel {
  readonly model: Model<string>;
  readonly apiKey?: string;
  dispose(): void;
}

function createLocalModelRegistration(input: RuntimeExecutionInput): PiCoreModelBinding {
  const provider = registerFauxProvider({
    provider: "waggle-model-gateway-local",
    models: [{ id: input.model.model, name: input.model.model }],
    tokensPerSecond: 0
  });
  const primaryTool = input.allowedTools[0];
  if (primaryTool === undefined) {
    provider.setResponses([
      fauxAssistantMessage(`PI core loop completed run ${input.runId} without a tool call.`)
    ]);
  } else {
    provider.setResponses([
      fauxAssistantMessage(fauxToolCall(primaryTool.name, createPiToolArguments(primaryTool, input), { id: `pi_tool_call_${input.runId}_1` }), { stopReason: "toolUse" }),
      fauxAssistantMessage(`PI core loop completed run ${input.runId} after governed tool execution.`)
    ]);
  }
  const model = provider.getModel(input.model.model) ?? provider.getModel();
  return { model, mode: "local_faux", rawProviderKeysAvailableToRunner: false, dispose: provider.unregister };
}

function createPiAgentLoopConfig(input: RuntimeExecutionInput, modelBinding: PiCoreModelBinding): AgentLoopConfig {
  return {
    model: modelBinding.model,
    ...resolvePiModelExecutionSettings(input.model, modelBinding.model.maxTokens),
    sessionId: input.sessionId,
    toolExecution: "sequential",
    convertToLlm: (messages) => messages.flatMap((message) => isLlmMessage(message) ? [message] : []),
    getApiKey: (provider) => provider === modelBinding.model.provider ? modelBinding.apiKey : undefined,
    afterToolCall: async ({ result }) => {
      const status = typeof result.details === "object" && result.details !== null && "status" in result.details
        ? (result.details as { readonly status?: unknown }).status
        : undefined;
      return { isError: status === "deny" || status === "error" };
    },
    shouldStopAfterTurn: ({ message }) => !message.content.some((content) => content.type === "toolCall")
  };
}

export function resolvePiModelExecutionSettings(model: RuntimeExecutionInput["model"], modelMaxTokens: number): Pick<AgentLoopConfig, "temperature" | "maxTokens" | "reasoning"> {
  const temperature = model.settings?.temperature;
  const requestedMaxTokens = model.settings?.maxOutputTokens;
  const reasoningEffort = model.settings?.reasoningEffort;
  const reasoning = reasoningEffort === "none" ? undefined : reasoningEffort ?? (model.thinkingLevel === "off" ? undefined : model.thinkingLevel);
  return {
    ...(typeof temperature === "number" && Number.isFinite(temperature) ? { temperature } : {}),
    ...(typeof requestedMaxTokens === "number" && Number.isFinite(requestedMaxTokens) && requestedMaxTokens > 0
      ? { maxTokens: Math.min(Math.floor(requestedMaxTokens), modelMaxTokens) }
      : {}),
    ...(reasoning === undefined ? {} : { reasoning })
  };
}

function createPiTool(tool: ToolDefinition, input: RuntimeExecutionInput): AgentTool<TSchema, JsonObject> {
  return {
    name: tool.name,
    label: tool.name,
    description: tool.description,
    parameters: tool.inputSchema as unknown as TSchema,
    executionMode: "sequential",
    execute: async (toolCallId, params, signal, onUpdate) => {
      onUpdate?.({ content: [{ type: "text", text: `Waggle Tool Proxy executing ${tool.name}.` }], details: { toolName: tool.name, status: "started" } });
      const result = await input.toolExecutor.execute({
        runId: input.runId,
        sessionId: input.sessionId,
        packageId: input.packageId,
        workspaceId: input.workspaceId,
        actorUserId: input.actorUserId,
        toolName: tool.name,
        toolVersion: tool.version ?? "unversioned",
        toolCallId,
        runtimeToolCallId: toolCallId,
        input: params,
        runPermissionBoundary: input.runPermissionBoundary,
        ...(signal === undefined ? {} : { signal })
      });
      return toPiToolResult(tool.name, result);
    }
  };
}

function toPiToolResult(toolName: string, result: RuntimeToolCallResult): AgentToolResult<JsonObject> {
  const toolResult: AgentToolResult<JsonObject> = {
    content: [{ type: "text", text: formatRuntimeToolResultForModel(result, toolName) }],
    details: {
      toolName,
      status: result.status,
      reason: result.reason ?? null,
      output: toJsonValue(result.output),
      auditRef: result.auditRef,
      traceRef: result.traceRef
    },
    ...(result.terminateTurn === true ? { terminate: true } : {})
  };
  return toolResult;
}

function toPiMessage(message: RuntimeMessage, input: RuntimeExecutionInput): AgentMessage {
  if (message.role === "assistant") {
    return {
      role: "assistant",
      content: [{ type: "text", text: message.content }],
      api: input.model.providerId,
      provider: input.model.providerId,
      model: input.model.model,
      usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      stopReason: "stop",
      timestamp: Date.now()
    };
  }
  return {
    role: "user",
    content: message.role === "system" ? `System context: ${message.content}` : message.content,
    timestamp: Date.now()
  };
}

function isLlmMessage(message: AgentMessage): message is Message {
  return typeof message === "object" && message !== null && "role" in message && (message.role === "user" || message.role === "assistant" || message.role === "toolResult");
}

function createPiToolArguments(tool: ToolDefinition, input: RuntimeExecutionInput): JsonObject {
  const required = Array.isArray(tool.inputSchema.required) ? tool.inputSchema.required.filter((key): key is string => typeof key === "string") : [];
  const properties = isJsonObject(tool.inputSchema.properties) ? tool.inputSchema.properties : {};
  const args: Record<string, unknown> = {};
  for (const key of required) {
    args[key] = defaultJsonSchemaValue(properties[key], input);
  }
  if (Object.keys(args).length === 0) {
    args.query = input.prompt;
  }
  if ("limit" in properties && args.limit === undefined) {
    args.limit = 1;
  }
  return toJsonObject(args);
}

function defaultJsonSchemaValue(schema: unknown, input: RuntimeExecutionInput): unknown {
  if (isJsonObject(schema)) {
    if (schema.type === "integer" || schema.type === "number") {
      return 1;
    }
    if (schema.type === "boolean") {
      return false;
    }
    if (schema.type === "array") {
      return [];
    }
    if (schema.type === "object") {
      return {};
    }
  }
  return input.prompt;
}

function toWaggleTraceEvent(runId: string, event: AgentEvent, sequence: number): RunTraceEvent {
  return {
    id: `pi_event_${runId}_${sequence}`,
    runId,
    type: `pi.${event.type}`,
    sequence,
    timestamp: new Date().toISOString(),
    actor: actorForPiEvent(event),
    payload: toJsonObject(event),
    redactionLevel: "partial"
  };
}

function actorForPiEvent(event: AgentEvent): RunTraceEvent["actor"] {
  if (event.type.startsWith("tool_execution")) return "tool";
  if (event.type.startsWith("message_")) return "model";
  return "runtime";
}

function extractFinalAssistantText(messages: readonly AgentMessage[]): string | undefined {
  const assistantMessages = messages.filter((message) => typeof message === "object" && message !== null && "role" in message && message.role === "assistant");
  const finalAssistant = assistantMessages.at(-1);
  if (finalAssistant === undefined || !("content" in finalAssistant) || !Array.isArray(finalAssistant.content)) {
    return undefined;
  }
  return finalAssistant.content.flatMap((content) => content.type === "text" ? [content.text] : []).join("").trim() || undefined;
}

export function extractTerminalAssistantFailure(messages: readonly AgentMessage[]): { readonly status: "failed" | "cancelled"; readonly error: string } | undefined {
  const assistantMessages = messages.filter((message) => typeof message === "object" && message !== null && "role" in message && message.role === "assistant");
  const finalAssistant = assistantMessages.at(-1);
  if (finalAssistant === undefined || !("stopReason" in finalAssistant)) {
    return undefined;
  }
  if (finalAssistant.stopReason === "length") return { status: "failed", error: "model_output_limit_reached" };
  if (finalAssistant.stopReason !== "error" && finalAssistant.stopReason !== "aborted") return undefined;
  const error = "errorMessage" in finalAssistant && typeof finalAssistant.errorMessage === "string" && finalAssistant.errorMessage.length > 0 ? finalAssistant.errorMessage : `provider_stream_${finalAssistant.stopReason}`;
  return { status: finalAssistant.stopReason === "aborted" ? "cancelled" : "failed", error };
}

function summarizeUsage(messages: readonly AgentMessage[]): RuntimeExecutionResult["usage"] | undefined {
  const usage = messages.reduce((summary, message) => {
    if (typeof message === "object" && message !== null && "role" in message && message.role === "assistant" && "usage" in message && isJsonObject(message.usage)) {
      summary.inputTokens += typeof message.usage.input === "number" ? message.usage.input : 0;
      summary.outputTokens += typeof message.usage.output === "number" ? message.usage.output : 0;
      summary.totalTokens += typeof message.usage.totalTokens === "number" ? message.usage.totalTokens : 0;
    }
    return summary;
  }, { inputTokens: 0, outputTokens: 0, totalTokens: 0 });
  return usage.totalTokens === 0 ? undefined : usage;
}

function sanitizeRuntimeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/token=[^\s]+/gi, "token=[redacted]").replace(/key=[^\s]+/gi, "key=[redacted]");
}

function toJsonValue(value: unknown): JsonObject | string | number | boolean | null | readonly unknown[] {
  if (value === undefined) {
    return null;
  }
  return JSON.parse(JSON.stringify(value)) as JsonObject | string | number | boolean | null | readonly unknown[];
}

function toJsonObject(value: unknown): JsonObject {
  const serialized = JSON.parse(JSON.stringify(value)) as unknown;
  return isJsonObject(serialized) ? serialized : { value: serialized === undefined ? null : serialized };
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
