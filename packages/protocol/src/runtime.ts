import type { JsonObject } from "./json.js";
import type { ResolvedRuntimeModelSelection } from "./model.js";
import type { RunPermissionBoundary } from "./run-permission-boundary.js";
import type { AgentRunRecord, AgentSessionRecord, AgentSessionWorld, ExecutionEnvironmentRef } from "./session.js";
import type { RunTraceEvent } from "./trace.js";
import type { ToolDefinition, ToolFailure } from "./tool.js";
import type { RunWorkspaceView } from "./workspace.js";

export type RuntimeStatus = "completed" | "failed" | "cancelled";

export type ModelRuntimeFailureCategory = "connection" | "authentication" | "rate_limit" | "quota" | "timeout" | "output_limit" | "invalid_response" | "adapter";

export type ModelRuntimeFailureCode =
  | "model_provider_connection_failed"
  | "model_provider_authentication_failed"
  | "model_provider_rate_limited"
  | "model_provider_quota_exhausted"
  | "model_provider_timeout"
  | "model_output_limit_reached"
  | "model_provider_invalid_response"
  | "model_adapter_failed";

export interface ModelRuntimeFailure {
  readonly code: ModelRuntimeFailureCode;
  readonly category: ModelRuntimeFailureCategory;
  readonly message: string;
  readonly retryable: boolean;
  readonly upstreamStatus?: number;
  readonly providerCode?: string;
}

export type RuntimeAdapterKind = "pi-core" | "pi-coding-sdk" | "openai-agents" | "opencode" | "openclaw" | "codex" | "claude-code" | "mock" | "custom";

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
  readonly filesystem: "ephemeral_readonly_root" | "read_only" | "read_write" | "staged_write";
}

export type RuntimeModelSelection = ResolvedRuntimeModelSelection;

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

export interface RuntimeToolCallInput {
  readonly runId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly toolName: string;
  readonly toolVersion: string;
  readonly toolCallId?: string;
  readonly runtimeToolCallId?: string;
  readonly callingAgentId?: string;
  readonly delegatedFromAgentId?: string;
  readonly input: unknown;
  readonly runPermissionBoundary: RunPermissionBoundary;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: RuntimeToolExecutionProgress) => void;
}

export interface RuntimeToolCallResult {
  readonly status: "ok" | "ask" | "deny" | "error";
  readonly reason?: string;
  readonly output?: unknown;
  readonly userVisibleText?: string;
  readonly auditRef: string;
  readonly traceRef: string;
  readonly llmSummary: string;
  readonly redactedDetails: JsonObject;
  readonly terminateTurn?: boolean;
  readonly failure?: ToolFailure;
}

/** Semantic aliases kept for adapter-facing APIs that describe execution rather than raw tool-call transport. */
export type RuntimeToolExecutionInput = RuntimeToolCallInput;
export type RuntimeToolExecutionResult = RuntimeToolCallResult;

export interface RuntimeToolExecutor {
  execute(input: RuntimeToolCallInput): Promise<RuntimeToolCallResult>;
}

export interface RuntimeRunInput {
  readonly runId: string;
  readonly projectId: string;
  readonly sessionId: string;
  readonly packageId: string;
  readonly packageVersion: string;
  readonly productId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly prompt: string;
  readonly systemPrompt: string;
  readonly contextMessages: readonly RuntimeMessage[];
  readonly packageBundle: JsonObject;
  readonly allowedTools: readonly ToolDefinition[];
  readonly runPermissionBoundary: RunPermissionBoundary;
  readonly workspace?: RunWorkspaceView;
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
  readonly failure?: ModelRuntimeFailure;
  /** @deprecated Use failure.message and the structured failure fields. */
  readonly error?: string;
  readonly usage?: RuntimeUsageSummary;
}

export interface LoadedAgentPackageBundle {
  readonly packageId: string;
  readonly version: string;
  readonly manifest: JsonObject;
  readonly systemPrompt?: string;
  readonly resources?: JsonObject;
}

export interface PackedRunContext {
  readonly runId: string;
  readonly messages: readonly RuntimeMessage[];
  readonly context: JsonObject;
  readonly tokenBudget?: number;
}

export type ResolvedToolDefinition = ToolDefinition;
export type ResolvedModelConfig = RuntimeModelSelection;

export interface RuntimeAdapterHealth {
  readonly id: string;
  readonly healthy: boolean;
  readonly metadata: JsonObject;
}

export interface RuntimeTurnInput {
  readonly run: AgentRunRecord;
  readonly session: AgentSessionRecord;
  readonly sessionWorld: AgentSessionWorld;
  readonly packageBundle: LoadedAgentPackageBundle;
  readonly runPermissionBoundary: RunPermissionBoundary;
  readonly packedContext: PackedRunContext;
  readonly tools: readonly ResolvedToolDefinition[];
  readonly model: ResolvedModelConfig;
  readonly environment: ExecutionEnvironmentRef;
  readonly eventSink: RuntimeEventSink;
  readonly toolExecutor: RuntimeToolExecutor;
  readonly abortSignal?: AbortSignal;
}

export interface RuntimeTurnResult {
  readonly runId: string;
  readonly status: RuntimeStatus;
  readonly finalText?: string;
  readonly failure?: ModelRuntimeFailure;
  /** @deprecated Use failure.message and the structured failure fields. */
  readonly error?: string;
  readonly usage?: RuntimeUsageSummary;
}

/** Semantic aliases kept for runtime adapters; the run-shaped payload remains unchanged. */
export type RuntimeExecutionInput = RuntimeRunInput;
export type RuntimeExecutionResult = RuntimeRunResult;

export interface RuntimeAdapter {
  readonly id: string;
  readonly kind: RuntimeAdapterKind;
  executeTurn?(input: RuntimeTurnInput): Promise<RuntimeTurnResult>;
  execute(input: RuntimeExecutionInput): Promise<RuntimeExecutionResult>;
  abort?(runId: string, reason: string): Promise<void>;
  health?(): Promise<RuntimeAdapterHealth>;
}

export interface RuntimeAdapterContract {
  readonly id: string;
  readonly kind: RuntimeAdapterKind;
  executeTurn(input: RuntimeTurnInput): Promise<RuntimeTurnResult>;
  resumeSession?(input: JsonObject): Promise<JsonObject>;
  abort?(runId: string, reason: string): Promise<void>;
  health(): Promise<RuntimeAdapterHealth>;
}

export const runtimeAdapterInvariants = [
  "Runtime Adapter can only call RuntimeToolExecutor for tools",
  "Runtime Adapter cannot directly call Product Tool Provider",
  "Runtime Adapter cannot read ProductIntegration credentials",
  "RuntimeToolExecutor must route through Tool Proxy"
] as const;
