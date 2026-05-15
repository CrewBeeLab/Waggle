import type { CapabilityToken } from "./capability-token.js";
import type { JsonObject } from "./json.js";
import type { RunTraceEvent } from "./trace.js";
import type { ToolDefinition } from "./tool.js";

export type RuntimeStatus = "completed" | "failed" | "cancelled";

export interface RuntimeMessage {
  readonly role: "system" | "user" | "assistant" | "tool";
  readonly content: string;
  readonly metadata?: JsonObject;
}

export interface SandboxRuntimeContext {
  readonly runRoot: string;
  readonly cwd: string;
  readonly agentDir: string;
  readonly scratchDir: string;
  readonly packageDir: string;
  readonly contextDir: string;
  readonly filesystem: "ephemeral_readonly_root";
}

export interface RuntimeModelSelection {
  readonly provider: "beeloop_model_gateway";
  readonly model: string;
  readonly thinkingLevel?: "off" | "minimal" | "low" | "medium" | "high" | "xhigh";
  readonly rawProviderKeysAvailableToRunner: false;
}

export interface RuntimeUsageSummary {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens?: number;
  readonly estimatedCostUsd?: number;
}

export interface RuntimeEventSink {
  emit(event: RunTraceEvent): Promise<void>;
  flush?(): Promise<void>;
}

export interface RuntimeToolExecutionProgress {
  readonly summary: string;
  readonly details?: JsonObject;
}

export interface RuntimeToolExecutionInput {
  readonly runId: string;
  readonly agentId: string;
  readonly mode: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly toolName: string;
  readonly toolVersion: string;
  readonly runtimeToolCallId?: string;
  readonly input: unknown;
  readonly capabilityToken: CapabilityToken;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: RuntimeToolExecutionProgress) => void;
}

export interface RuntimeToolExecutionResult {
  readonly status: "allowed" | "denied" | "failed";
  readonly reason?: string;
  readonly llmSummary: string;
  readonly redactedDetails: JsonObject;
  readonly terminateTurn?: boolean;
}

export interface RuntimeToolExecutor {
  execute(input: RuntimeToolExecutionInput): Promise<RuntimeToolExecutionResult>;
}

export interface RuntimeRunInput {
  readonly runId: string;
  readonly agentId: string;
  readonly mode: string;
  readonly packageVersion: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly prompt: string;
  readonly systemPrompt: string;
  readonly contextMessages: readonly RuntimeMessage[];
  readonly packageBundle: JsonObject;
  readonly allowedTools: readonly ToolDefinition[];
  readonly capabilityToken: CapabilityToken;
  readonly sandbox: SandboxRuntimeContext;
  readonly model: RuntimeModelSelection;
  readonly eventSink: RuntimeEventSink;
  readonly toolExecutor: RuntimeToolExecutor;
  readonly abortSignal?: AbortSignal;
}

export interface RuntimeRunResult {
  readonly runId: string;
  readonly status: RuntimeStatus;
  readonly finalText?: string;
  readonly error?: string;
  readonly usage?: RuntimeUsageSummary;
}

export interface RuntimeAdapter {
  readonly id: string;
  execute(input: RuntimeRunInput): Promise<RuntimeRunResult>;
}
