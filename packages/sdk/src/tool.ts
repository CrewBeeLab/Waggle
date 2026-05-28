import type { JsonSchema } from "./json.js";

export type RiskLevel = "low" | "medium" | "high" | "critical" | "system";

export type ToolImplementationType = "product_api" | "waggle_builtin" | "external_adapter" | "native_harness";

export type ToolEffect = "read" | "propose" | "draft" | "event" | "write" | "destructive" | "system";

export type ToolExecutionMode = "sequential" | "parallel";

export interface ToolDefinition<Input = unknown, Output = unknown> {
  name: string;
  version?: string;
  description: string;
  namespace?: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  implementationType?: ToolImplementationType;
  endpoint?: string;
  requiredScope: string;
  riskLevel: RiskLevel;
  confirmationRequired: boolean;
  resourceScopes: string[];
  implementationEndpoint: string;
  auditPolicy: string;
  timeoutMs: number;
  retryPolicy: { maxAttempts: number };
  idempotency?: { required: boolean; keyFields: string[] };
  rateLimit?: { perRun: number; perMinute: number };
  audit?: { level: "summary" | "full" | "redacted"; redactFields: string[] };
  effect: ToolEffect;
  directBusinessWrite: boolean;
  idempotencyRequired?: boolean;
  sandboxRequirement?: "none" | "tool" | "run" | "session" | "workspace" | "environment";
  redactionPolicy?: string;
  executionMode?: ToolExecutionMode;
  readonly __input?: Input;
  readonly __output?: Output;
}

export interface ToolDefinitionV06<Input = unknown, Output = unknown> extends ToolDefinition<Input, Output> {
  version: string;
  namespace: string;
  implementationType: ToolImplementationType;
  idempotencyRequired: boolean;
  sandboxRequirement?: "none" | "tool" | "session" | "environment";
}

export const toolDefinitionV06Invariants = [
  "ToolDefinition describes tool capability, not AgentPackage authorization",
  "ToolDefinition must not contain allowedAgents or allowedModes",
  "write and destructive tools require idempotency and confirmation policy",
  "tool execution authorization is compiled into RunPermissionBoundary and enforced by Tool Proxy"
] as const;
