import type { JsonObject } from "@crewbeelab/waggle-protocol";

export const modelGatewayResponsibilities = [
  "provider configuration",
  "API key isolation",
  "model routing",
  "token budget",
  "rate limit",
  "cost accounting",
  "request redaction",
  "response summary logging",
  "fallback",
  "local and cloud model adapters"
] as const;

export const modelGatewayBoundary = {
  rawProviderKeysEnterSandbox: false,
  agentCallsProviderDirectly: false,
  piAdapterUsesGateway: true
} as const;

export interface ModelCompletionRequest {
  readonly runId: string;
  readonly model: string;
  readonly messages: readonly JsonObject[];
  readonly tokenBudget?: number;
  readonly metadata?: JsonObject;
}

export interface ModelCompletionResult {
  readonly text: string;
  readonly usage?: JsonObject;
  readonly redactedProviderMetadata: JsonObject;
}

export interface ModelStreamRequest extends ModelCompletionRequest {}

export interface ModelStreamEvent {
  readonly type: "delta" | "completed" | "failed";
  readonly textDelta?: string;
  readonly error?: string;
  readonly metadata?: JsonObject;
}

export interface ModelGateway {
  complete(input: ModelCompletionRequest): Promise<ModelCompletionResult>;
  stream(input: ModelStreamRequest): AsyncIterable<ModelStreamEvent>;
}

export * from "./model-credential-store.js";
export * from "./run-model-resolver-service.js";
