import type { JsonSchema } from "./json.js";
import type { ConfirmationOwner } from "./product-integration.js";

export type RiskLevel = "low" | "medium" | "high" | "critical" | "system";

export type ToolImplementationType = "product_provider" | "product_api" | "waggle_builtin" | "external_adapter" | "native_harness";

export type ToolEffect = "read" | "propose" | "draft" | "event" | "write" | "destructive" | "execute" | "external" | "system";

export type ToolExecutionMode = "sequential" | "parallel";

export interface ToolDefinition<Input = unknown, Output = unknown> {
  name: string;
  version?: string;
  description: string;
  namespace?: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  providerRef?: string;
  implementationType?: ToolImplementationType;
  endpoint?: string;
  requiredScope: string;
  riskLevel: RiskLevel;
  confirmationRequired: boolean;
  defaultDecision?: "allow" | "deny" | "ask" | "product_confirmation_required";
  confirmationOwner?: ConfirmationOwner;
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
  toolProxyRequired?: true;
  productCredentialPolicy?: "tool_proxy_injected" | "none";
  outputContract?: "ToolResult" | "BusinessEffectProposal" | "ArtifactRef" | "ContextRef";
  agentCallable?: boolean;
  requiresConfirmedProposal?: boolean;
  requiresProductSignature?: boolean;
  directMode?: {
    readonly defaultDecision?: "allow" | "deny" | "ask";
    readonly userVisibleLabel?: string;
  };
  productMode?: {
    readonly exposeToolNameToUser: false;
    readonly proposalRequired?: boolean;
    readonly commitRequiresProductConfirmation?: boolean;
  };
  readonly __input?: Input;
  readonly __output?: Output;
}

export interface RegisteredToolDefinition<Input = unknown, Output = unknown> extends ToolDefinition<Input, Output> {
  version: string;
  namespace: string;
  implementationType: ToolImplementationType;
  idempotencyRequired: boolean;
  sandboxRequirement?: "none" | "tool" | "session" | "environment";
}

export const registeredToolDefinitionInvariants = [
  "ToolDefinition describes tool capability, not AgentPackage authorization",
  "ToolDefinition must not contain allowedAgents or allowedModes",
  "write and destructive tools require idempotency and confirmation policy",
  "tool execution authorization is compiled into RunPermissionBoundary and enforced by Tool Proxy"
] as const;

export const toolDefinitionInvariants = [
  "Tool is a product or Waggle action, not an arbitrary API bucket",
  "ToolDefinition must not contain allowedAgents or allowedModes",
  "product.api.call, execute_anything, manage_everything, raw_sql, and arbitrary URL fetch tools are forbidden",
  "write and destructive tools require idempotency and confirmation policy",
  "all runtime tool calls are executed through Tool Proxy and audited"
] as const;
