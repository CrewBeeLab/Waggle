import type { AgentPackageKind, ExecutionEnvironmentType, RuntimeAdapterId, WorkerProfile } from "./agent-package.js";
import type { JsonObject, JsonSchema } from "./json.js";

export type AgentPackageSourceKind = "agent-package";
export type AgentPackageAuthorPackageKind = "agent" | "team" | "flow";
export type AgentPackageAuthorPermissionDecision = "allow" | "ask" | "deny";
export type AgentPackageAuthorRisk = "low" | "medium" | "high" | "critical" | "system" | string;
export type AgentPackageAuthorEffect = "read" | "propose" | "draft" | "business_effect_proposal" | "write" | "destructive" | "external_side_effect" | string;

export interface AgentPackageAuthorSkillRef {
  readonly ref: string;
  readonly optional?: boolean;
  readonly use_when?: string;
}

export interface AgentPackageAuthorPackageSource {
  readonly schema?: string;
  readonly kind: AgentPackageSourceKind;
  readonly id: string;
  readonly version: string;
  readonly package_kind: AgentPackageAuthorPackageKind;
  readonly status?: "draft" | "reviewing" | "approved" | "released" | "deprecated";
  readonly name: string;
  readonly description: string;
  readonly owner?: {
    readonly organization?: string;
    readonly product?: string;
    readonly maintainers?: readonly string[];
  };
  readonly entrypoint: {
    readonly type: AgentPackageAuthorPackageKind;
    readonly ref: string;
    readonly exposure?: "user_selectable" | "internal" | "system";
  };
  readonly product_integration?: {
    readonly id: string;
    readonly required?: boolean;
  };
  readonly runtime: {
    readonly adapter: RuntimeAdapterId;
    readonly model?: string;
    readonly worker_profile?: WorkerProfile;
    readonly environment?: ExecutionEnvironmentType;
    readonly sandbox_profile?: string;
    readonly supported_adapters?: readonly RuntimeAdapterId[];
  };
  readonly tools: {
    readonly uses: readonly string[];
  };
  readonly contracts?: {
    readonly input?: { readonly schema_ref?: string; readonly schema?: JsonSchema };
    readonly output?: { readonly schema_ref?: string; readonly schema?: JsonSchema };
    readonly ui?: { readonly schema_ref?: string; readonly schema?: JsonSchema };
    readonly artifact?: { readonly schema_ref?: string; readonly schema?: JsonSchema };
  };
  readonly policy: { readonly ref: string };
  readonly context?: {
    readonly ref?: string;
    readonly required_product_context?: readonly string[];
  };
  readonly skills?: {
    readonly uses: readonly AgentPackageAuthorSkillRef[];
  };
  readonly evals: { readonly ref: string };
  readonly projection?: {
    readonly targets: readonly string[];
  };
}

export interface AgentPackageAuthorAgentSource {
  readonly id?: string;
  readonly name?: string;
  readonly description?: string;
  readonly role?: string;
  readonly model_preference?: string;
  readonly tools?: readonly string[];
  readonly output_contract?: string;
  readonly mission?: string;
  readonly scope?: JsonObject;
  readonly responsibility?: string;
  readonly non_goals?: readonly string[];
  readonly operating_principles?: readonly string[];
  readonly workflow?: readonly string[];
  readonly tool_use?: readonly string[];
  readonly completion_criteria?: readonly string[];
  readonly failure_recovery?: readonly string[];
  readonly examples?: readonly JsonObject[];
  readonly markdown?: string;
}

export interface AgentPackageAuthorTeamLeaderSource {
  readonly agent_ref: string;
  readonly owns_final_response?: boolean;
}

export interface AgentPackageAuthorTeamMemberSource {
  readonly file?: string;
  readonly profile_ref?: string;
  readonly responsibility: string;
  readonly use_when?: string;
  readonly avoid_when?: string;
  readonly delegate_when?: string;
  readonly delegate_mode?: "leader_owned" | "handoff" | "round_robin" | "flow_controlled" | "read_only_support" | "patch_execution" | string;
  readonly return_contract?: string;
}

export interface AgentPackageAuthorTeamSource {
  readonly schema?: string;
  readonly id: string;
  readonly version?: string;
  readonly name: string;
  readonly description?: string;
  readonly leader: string | AgentPackageAuthorTeamLeaderSource;
  readonly mission?: {
    readonly objective: string;
    readonly success_definition?: readonly string[];
  };
  readonly members: Readonly<Record<string, AgentPackageAuthorTeamMemberSource>>;
  readonly workflow?: { readonly stages: readonly string[] };
  readonly review?: {
    readonly required_when: readonly string[];
    readonly reviewer: string;
  };
  readonly completion_gate?: { readonly required_checks: readonly string[] };
  readonly completion_criteria?: readonly string[];
}

export interface AgentPackageAuthorFlowNodeSource {
  readonly id: string;
  readonly type: "agent" | "tool" | "gate" | "join" | "retry" | "custom" | string;
  readonly ref?: string;
  readonly next?: readonly string[];
  readonly config?: JsonObject;
}

export interface AgentPackageAuthorFlowSource {
  readonly schema?: string;
  readonly id: string;
  readonly name?: string;
  readonly description?: string;
  readonly nodes: readonly AgentPackageAuthorFlowNodeSource[];
  readonly entry_node: string;
  readonly completion_criteria?: readonly string[];
}

export interface AgentPackageAuthorPolicyRuleSource {
  readonly tools?: readonly string[];
  readonly namespaces?: readonly string[];
  readonly match?: string;
  readonly effect?: AgentPackageAuthorEffect;
  readonly risk?: AgentPackageAuthorRisk;
  readonly risk_level?: AgentPackageAuthorRisk;
  readonly decision: AgentPackageAuthorPermissionDecision;
  readonly reason?: string;
  readonly confirmation_required?: boolean;
  readonly second_confirmation_required?: boolean;
  readonly confirmation?: {
    readonly required?: boolean;
    readonly owner?: "product_ui" | "product_backend" | "admin" | "user" | string;
    readonly second_confirmation?: boolean;
  };
}

export interface AgentPackageAuthorPolicySource {
  readonly schema?: string;
  readonly instruction_precedence?: readonly string[];
  readonly default_tool_decision?: "deny";
  readonly permissions?: {
    readonly default_tool_decision: "deny";
    readonly rules: readonly AgentPackageAuthorPolicyRuleSource[];
  };
  readonly tool_permissions?: readonly AgentPackageAuthorPolicyRuleSource[];
  readonly forbidden_actions?: readonly string[];
  readonly data_boundary?: {
    readonly model_may_see?: readonly string[];
    readonly model_must_not_see?: readonly string[];
    readonly trace_payload_policy?: "none" | "redacted" | "summary" | string;
  };
  readonly guardrails?: {
    readonly input?: readonly string[];
    readonly output?: readonly string[];
    readonly tool?: readonly string[];
  };
  readonly approval?: {
    readonly required_for: readonly string[];
  };
  readonly human_review?: {
    readonly required_for: readonly string[];
  };
  readonly idempotency?: {
    readonly required_for: readonly string[];
  };
  readonly trace?: {
    readonly record_tool_calls?: boolean;
    readonly record_permission_decisions?: boolean;
    readonly redact_inputs?: boolean;
    readonly redact_outputs?: boolean;
  };
}

export interface AgentPackageAuthorEvalCaseSource {
  readonly id: string;
  readonly description: string;
  readonly input: JsonObject;
  readonly expect: JsonObject;
}

export interface AgentPackageAuthorEvalsSource {
  readonly schema?: string;
  readonly release_gate?: {
    readonly required: boolean;
    readonly min_pass_rate?: number;
    readonly required_cases?: readonly string[];
  };
  readonly cases: readonly AgentPackageAuthorEvalCaseSource[];
}

export interface AgentPackageAuthorToolSource {
  readonly name: string;
  readonly version?: string;
  readonly title?: string;
  readonly description: string;
  readonly source?: "product_integration" | "package_local" | "mcp" | "beeloop_builtin" | string;
  readonly operation?: string;
  readonly implementation_type?: string;
  readonly risk?: AgentPackageAuthorRisk;
  readonly risk_level?: AgentPackageAuthorRisk;
  readonly effect: AgentPackageAuthorEffect;
  readonly input_schema?: JsonSchema | string;
  readonly input_schema_ref?: string;
  readonly output_schema?: JsonSchema | string;
  readonly output_schema_ref?: string;
  readonly confirmation_required?: boolean;
  readonly requires_confirmation?: boolean;
  readonly direct_business_write?: boolean;
  readonly idempotency_required?: boolean;
}

export interface AgentPackageAuthorToolsSource {
  readonly schema?: string;
  readonly tools: readonly AgentPackageAuthorToolSource[];
}

export interface AgentPackageAuthorContextSource {
  readonly schema?: string;
  readonly model_context?: JsonObject;
  readonly runtime_context?: JsonObject;
  readonly conversation?: JsonObject;
  readonly memory?: JsonObject;
  readonly product_context?: JsonObject;
  readonly resources?: JsonObject;
}

export interface AgentPackageAuthorResourceSource {
  readonly uri: string;
  readonly name: string;
  readonly mimeType?: string;
  readonly description?: string;
}

export interface AgentPackageAuthorPromptSource {
  readonly id: string;
  readonly description: string;
  readonly template_ref?: string;
  readonly arguments?: JsonObject;
}

export interface AgentPackageAuthorSourceBundle {
  readonly sourceFormat: "agent_package_author_sources";
  readonly package: AgentPackageAuthorPackageSource;
  readonly agent?: AgentPackageAuthorAgentSource;
  readonly team?: AgentPackageAuthorTeamSource;
  readonly flow?: AgentPackageAuthorFlowSource;
  readonly policy: AgentPackageAuthorPolicySource;
  readonly evals: AgentPackageAuthorEvalsSource;
  readonly tools?: AgentPackageAuthorToolsSource;
  readonly context?: AgentPackageAuthorContextSource;
  readonly resources?: readonly AgentPackageAuthorResourceSource[];
  readonly prompts?: readonly AgentPackageAuthorPromptSource[];
}

export type CompiledAgentPackageAuthorPackageKind = Extract<AgentPackageKind, "agent" | "team" | "flow">;
