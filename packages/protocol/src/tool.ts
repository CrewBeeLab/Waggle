import type { JsonObject, JsonSchema } from "./json.js";
import type { ConfirmationOwner } from "./product-integration.js";

export type RiskLevel = "low" | "medium" | "high" | "critical" | "system";

export type ToolImplementationType = "product_provider" | "product_api" | "waggle_builtin" | "external_adapter" | "native_harness";

export type ToolEffect = "read" | "propose" | "draft" | "event" | "write" | "destructive" | "execute" | "external" | "system";

export type ToolExecutionMode = "sequential" | "parallel";

export type ToolFailureCategory = "schema_input" | "patch_parse" | "path_guard" | "policy" | "workspace_view" | "provider" | "internal";

export type ToolFailureRecoveryAction = "revise_input" | "request_permission" | "inspect_workspace" | "retry" | "contact_operator" | "stop";

export interface ToolFailure extends JsonObject {
  readonly category: ToolFailureCategory;
  readonly code: string;
  readonly reason: string;
  readonly recoveryAction: ToolFailureRecoveryAction;
  readonly retryable: boolean;
  readonly inputFingerprint?: string | undefined;
}

export interface FileRef {
  readonly path: string;
  readonly uri?: string | undefined;
  readonly contentHash?: string | undefined;
}

export interface DiffRef {
  readonly diffId?: string | undefined;
  readonly uri?: string | undefined;
  readonly path?: string | undefined;
  readonly summary?: string | undefined;
}

export interface ArtifactRef {
  readonly artifactId?: string | undefined;
  readonly uri?: string | undefined;
  readonly path?: string | undefined;
  readonly title?: string | undefined;
}

export interface ConfirmationRef {
  readonly confirmationId?: string | undefined;
  readonly status?: string | undefined;
}

export interface ToolPreview {
  readonly kind: "text" | "code" | "file" | "diff" | "terminal" | "json_summary" | "none";
  readonly label?: string | undefined;
  readonly content?: string | undefined;
  readonly path?: string | undefined;
  readonly language?: string | undefined;
  readonly lineCount?: number | undefined;
  readonly byteSize?: number | undefined;
  readonly truncated?: boolean | undefined;
  readonly stdoutPreview?: string | undefined;
  readonly stderrPreview?: string | undefined;
  readonly exitCode?: number | undefined;
  readonly summaryItems?: readonly { readonly label: string; readonly value: string }[] | undefined;
}

export type ToolPublicAction =
  | { readonly type: "open_file"; readonly file: FileRef }
  | { readonly type: "review_diff"; readonly diff: DiffRef }
  | { readonly type: "open_artifact"; readonly artifact: ArtifactRef }
  | { readonly type: "copy_command" }
  | { readonly type: "show_full_output"; readonly outputRef: string }
  | { readonly type: "open_developer_record"; readonly traceRef: string };

export interface ToolCallPublicView {
  readonly toolCallId: string;
  readonly toolName?: string | undefined;
  readonly displayName: string;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly summary: string;
  readonly target?: string | undefined;
  readonly status: "pending" | "running" | "succeeded" | "failed" | "denied" | "needs_approval";
  readonly effect: ToolEffect;
  readonly riskLevel: RiskLevel;
  readonly durationMs?: number | undefined;
  readonly inputPreview?: ToolPreview | undefined;
  readonly outputPreview?: ToolPreview | undefined;
  readonly relatedFiles?: readonly FileRef[] | undefined;
  readonly diffRef?: DiffRef | undefined;
  readonly artifactRef?: ArtifactRef | undefined;
  readonly confirmationRef?: ConfirmationRef | undefined;
  readonly actions?: readonly ToolPublicAction[] | undefined;
  readonly failure?: ToolFailure | undefined;
  readonly developerRefs?: {
    readonly rawInputRef?: string | undefined;
    readonly rawOutputRef?: string | undefined;
    readonly traceRef?: string | undefined;
    readonly auditRef?: string | undefined;
  } | undefined;
}

export interface ToolUiMetadata {
  readonly displayName?: string;
  readonly gerund?: string;
  readonly defaultDisplay?: "tiny" | "compact" | "expanded";
  readonly summaryTemplate?: string;
  readonly targetFields?: readonly string[];
  readonly inspectorKind?: "file" | "diff" | "terminal" | "artifact" | "json" | "none";
}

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
  ui?: ToolUiMetadata;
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
