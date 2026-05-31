import type { RuntimeMessage, RuntimeRunInput } from "@crewbeelab/waggle-protocol";
import { contextSectionDisplayOrder } from "@crewbeelab/waggle-core";

export type PiAgentMessageRole = RuntimeMessage["role"] | "toolResult";

export interface PiAgentMessagePlan {
  readonly role: PiAgentMessageRole;
  readonly content: string;
  readonly source: "waggle_context" | "current_user_message" | "pi_agent_message";
  readonly llmVisible: true;
  readonly implementationStatus: "contract_skeleton";
}

export interface PiMessageBridgePlan {
  readonly bridge: "waggle_context_packager_to_pi_agent_messages";
  readonly input: "PackedRunContext";
  readonly output: "AgentMessage[]";
  readonly systemPromptPlacement: "AgentContext.systemPrompt_not_regular_message";
  readonly filtersUiOnlyMessagesBeforeLlm: true;
  readonly preservesTraceOnlyMessagesInWaggleLog: true;
  readonly convertToLlmOwner: "waggle_message_bridge";
  readonly transformContextOwner: "waggle_context_packager";
  readonly contextPriority: readonly string[];
  readonly messageCount: number;
  readonly implementationStatus: "contract_skeleton";
}

export const piContextPriority = contextSectionDisplayOrder;

export function toPiMessages(input: Pick<RuntimeRunInput, "contextMessages" | "prompt">): readonly PiAgentMessagePlan[] {
  return [
    ...input.contextMessages.map((message): PiAgentMessagePlan => ({
      role: message.role,
      content: message.content,
      source: "waggle_context",
      llmVisible: true,
      implementationStatus: "contract_skeleton"
    })),
    {
      role: "user",
      content: input.prompt,
      source: "current_user_message",
      llmVisible: true,
      implementationStatus: "contract_skeleton"
    }
  ];
}

export function fromPiMessages(messages: readonly PiAgentMessagePlan[]): readonly RuntimeMessage[] {
  return messages.map((message): RuntimeMessage => ({
    role: message.role === "toolResult" ? "tool" : message.role,
    content: message.content,
    metadata: { source: "pi_agent_message" }
  }));
}

export function createPiMessageBridgePlan(input: Pick<RuntimeRunInput, "contextMessages" | "prompt">): PiMessageBridgePlan {
  return {
    bridge: "waggle_context_packager_to_pi_agent_messages",
    input: "PackedRunContext",
    output: "AgentMessage[]",
    systemPromptPlacement: "AgentContext.systemPrompt_not_regular_message",
    filtersUiOnlyMessagesBeforeLlm: true,
    preservesTraceOnlyMessagesInWaggleLog: true,
    convertToLlmOwner: "waggle_message_bridge",
    transformContextOwner: "waggle_context_packager",
    contextPriority: piContextPriority,
    messageCount: toPiMessages(input).length,
    implementationStatus: "contract_skeleton"
  };
}
