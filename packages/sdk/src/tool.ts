import type { JsonSchema } from "./json.js";

export type RiskLevel = "low" | "medium" | "high" | "critical" | "system";

export type ToolImplementationType = "product_api" | "beeloop_builtin" | "external_adapter";

export type ToolEffect = "read" | "propose" | "draft" | "event" | "write" | "destructive";

export interface ToolDefinition<Input = unknown, Output = unknown> {
  name: string;
  version: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  implementationType?: ToolImplementationType;
  endpoint?: string;
  requiredScope: string;
  riskLevel: RiskLevel;
  confirmationRequired: boolean;
  allowedAgents: string[];
  allowedModes: string[];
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
  readonly __input?: Input;
  readonly __output?: Output;
}
