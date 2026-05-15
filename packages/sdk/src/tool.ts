import type { JsonSchema } from "./json.js";

export type RiskLevel = "low" | "medium" | "high" | "critical" | "system";

export interface ToolDefinition<Input = unknown, Output = unknown> {
  name: string;
  version: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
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
  effect: "read" | "propose" | "draft" | "event" | "write";
  directBusinessWrite: boolean;
  readonly __input?: Input;
  readonly __output?: Output;
}
