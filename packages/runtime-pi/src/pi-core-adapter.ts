import { agentLoopContinue } from "@earendil-works/pi-agent-core";
import type { AgentContext, AgentEvent, AgentLoopConfig, AgentMessage, AgentTool } from "@earendil-works/pi-agent-core";
import type { RuntimeRunInput } from "@crewbeelab/beeloop-sdk";
import { piEventBridgePlan, type PiEventBridgePlan } from "./pi-event-bridge.js";
import { createPiMessageBridgePlan, type PiMessageBridgePlan } from "./pi-message-bridge.js";
import { createPiModelBridgePlan, type PiModelBridgePlan } from "./pi-model-bridge.js";
import { piToolBridgePlan, type PiToolBridgePlan } from "./pi-tool-bridge.js";

export interface PiCoreImportedTypes {
  readonly context: AgentContext;
  readonly message: AgentMessage;
  readonly tool: AgentTool;
  readonly event: AgentEvent;
  readonly config: AgentLoopConfig;
}

export const piCoreValueImports = {
  agentLoopContinue
} as const;

export const piCoreRealImportPlan = {
  packageName: "@earendil-works/pi-agent-core",
  valueImports: ["agentLoopContinue"],
  typeImports: ["AgentContext", "AgentMessage", "AgentTool", "AgentLoopConfig", "AgentEvent"],
  executesPiCore: false,
  implementationStatus: "contract_skeleton"
} as const;

export interface PiCoreAgentContextPlan {
  readonly contextType: "AgentContext";
  readonly messageOwner: "beeloop_core";
  readonly messageCount: number;
  readonly contextSource: "RuntimeRunInput";
  readonly contextPackingOwner: "beeloop_context_packager";
  readonly memoryOwner: "beeloop_memory_service";
  readonly implementationStatus: "contract_skeleton";
}

export interface PiCoreToolPlan {
  readonly toolType: "AgentTool";
  readonly activeToolNames: readonly string[];
  readonly toolRegistryOwner: "beeloop_tool_registry";
  readonly executionPath: "RuntimeToolExecutor.execute";
  readonly permissionOwner: "beeloop_permission_guard";
  readonly implementationStatus: "contract_skeleton";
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
  readonly durableRetryOwner: "beeloop_run_runtime";
  readonly executesPiCore: false;
  readonly realImportPlan: typeof piCoreRealImportPlan;
  readonly implementationStatus: "contract_skeleton";
}

export interface PiCoreInitialStatePlan {
  readonly systemPromptSource: "LoadedAgentPackageBundle.systemPrompt";
  readonly messagesSource: "PackedRunContext";
  readonly toolsSource: "ResolvedToolDefinition[]";
  readonly modelSource: "BeeLoop Model Gateway";
  readonly thinkingLevelSource: "ResolvedModelConfig";
  readonly implementationStatus: "contract_skeleton";
}

export interface PiCoreHookPlan {
  readonly beforeToolCall: "early_reject_and_trace_preflight";
  readonly afterToolCall: "sanitize_and_trace_tool_result";
  readonly authoritativePermissionDecision: "RuntimeToolExecutor.execute";
  readonly shouldStopAfterTurnOwner: "beeloop_run_runtime";
  readonly implementationStatus: "contract_skeleton";
}

export interface PiCoreDurableTurnPlan {
  readonly messageEndPersistence: "append BeeLoop durable message event";
  readonly toolEventPersistence: "append BeeLoop tool trace event";
  readonly turnEndPersistence: "append turn summary";
  readonly resumeSource: "BeeLoop durable run_trace_events and agent_messages";
  readonly piSessionJsonlIsDurabilitySource: false;
  readonly implementationStatus: "contract_skeleton";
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
  readonly beeLoopOwnsLifecycle: true;
  readonly beeLoopOwnsMessages: true;
  readonly beeLoopOwnsRetryAndResume: true;
  readonly implementationStatus: "contract_skeleton";
}

export interface PiCoreAdapterDepsPlan {
  readonly toolExecutor: "RuntimeToolExecutor";
  readonly eventSink: "RuntimeEventSink";
  readonly contextPackager: "BeeLoop Context Packager";
  readonly modelGateway: "BeeLoop Model Gateway";
}

export class PiCoreAdapter {
  readonly id = "pi-core";
  readonly kind = "pi-core";
  readonly layer = "core";
  readonly productionDefault = true;
  readonly implementationStatus = "contract_skeleton";

  constructor(readonly deps: PiCoreAdapterDepsPlan) {}

  createExecutionPlan(input: RuntimeRunInput): PiCoreAdapterExecutionPlan {
    return {
      adapter: "pi-core",
      layer: "core",
      productionDefault: true,
      runId: input.runId,
      agentContext: {
        contextType: "AgentContext",
        messageOwner: "beeloop_core",
        messageCount: input.contextMessages.length + 1,
        contextSource: "RuntimeRunInput",
        contextPackingOwner: "beeloop_context_packager",
        memoryOwner: "beeloop_memory_service",
        implementationStatus: "contract_skeleton"
      },
      initialState: {
        systemPromptSource: "LoadedAgentPackageBundle.systemPrompt",
        messagesSource: "PackedRunContext",
        toolsSource: "ResolvedToolDefinition[]",
        modelSource: "BeeLoop Model Gateway",
        thinkingLevelSource: "ResolvedModelConfig",
        implementationStatus: "contract_skeleton"
      },
      tools: {
        toolType: "AgentTool",
        activeToolNames: input.allowedTools.map((tool) => tool.name),
        toolRegistryOwner: "beeloop_tool_registry",
        executionPath: "RuntimeToolExecutor.execute",
        permissionOwner: "beeloop_permission_guard",
        implementationStatus: "contract_skeleton"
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
        durableRetryOwner: "beeloop_run_runtime",
        executesPiCore: false,
        realImportPlan: piCoreRealImportPlan,
        implementationStatus: "contract_skeleton"
      },
      hooks: {
        beforeToolCall: "early_reject_and_trace_preflight",
        afterToolCall: "sanitize_and_trace_tool_result",
        authoritativePermissionDecision: "RuntimeToolExecutor.execute",
        shouldStopAfterTurnOwner: "beeloop_run_runtime",
        implementationStatus: "contract_skeleton"
      },
      durableTurns: {
        messageEndPersistence: "append BeeLoop durable message event",
        toolEventPersistence: "append BeeLoop tool trace event",
        turnEndPersistence: "append turn summary",
        resumeSource: "BeeLoop durable run_trace_events and agent_messages",
        piSessionJsonlIsDurabilitySource: false,
        implementationStatus: "contract_skeleton"
      },
      modelBridge: createPiModelBridgePlan(input.model),
      beeLoopOwnsLifecycle: true,
      beeLoopOwnsMessages: true,
      beeLoopOwnsRetryAndResume: true,
      implementationStatus: "contract_skeleton"
    };
  }
}
