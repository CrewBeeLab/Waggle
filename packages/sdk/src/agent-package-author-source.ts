import type { AgentPackageKind, ExecutionEnvironmentType, RuntimeAdapterId, WorkerProfile } from "./agent-package.js";
import type { JsonObject } from "./json.js";

export type AgentPackageSourceKind = "agent-package";
export type AgentPackageAuthorPackageKind = "agent" | "team";
export type AgentPackageAuthorPermissionDecision = "allow" | "ask" | "deny";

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
    readonly worker_profile?: WorkerProfile;
    readonly environment?: ExecutionEnvironmentType;
    readonly sandbox_profile?: string;
    readonly supported_adapters?: readonly RuntimeAdapterId[];
  };
  readonly tools: {
    readonly uses: readonly string[];
  };
  readonly contracts?: {
    readonly input?: { readonly schema_ref: string };
    readonly output?: { readonly schema_ref: string };
    readonly ui?: { readonly schema_ref: string };
    readonly artifact?: { readonly schema_ref: string };
  };
  readonly policy: { readonly ref: string };
  readonly context?: {
    readonly ref?: string;
    readonly required_product_context?: readonly string[];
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
  readonly responsibility?: string;
  readonly non_goals?: readonly string[];
  readonly operating_principles?: readonly string[];
  readonly tool_use?: readonly string[];
  readonly completion_criteria?: readonly string[];
  readonly markdown?: string;
}

export interface AgentPackageAuthorTeamMemberSource {
  readonly file: string;
  readonly responsibility: string;
  readonly delegate_when?: string;
  readonly delegate_mode?: string;
}

export interface AgentPackageAuthorTeamSource {
  readonly schema?: string;
  readonly id: string;
  readonly name: string;
  readonly leader: string;
  readonly mission?: {
    readonly objective: string;
    readonly success_definition?: readonly string[];
  };
  readonly members: Readonly<Record<string, AgentPackageAuthorTeamMemberSource>>;
  readonly workflow?: { readonly stages: readonly string[] };
  readonly completion_gate?: { readonly required_checks: readonly string[] };
}

export interface AgentPackageAuthorPolicyRuleSource {
  readonly tools?: readonly string[];
  readonly namespaces?: readonly string[];
  readonly effect?: string;
  readonly risk_level?: string;
  readonly decision: AgentPackageAuthorPermissionDecision;
  readonly reason: string;
  readonly confirmation_required?: boolean;
  readonly second_confirmation_required?: boolean;
}

export interface AgentPackageAuthorPolicySource {
  readonly schema?: string;
  readonly instruction_precedence?: readonly string[];
  readonly data_boundary?: {
    readonly model_may_see?: readonly string[];
    readonly model_must_not_see?: readonly string[];
  };
  readonly permissions: {
    readonly default_tool_decision: "deny";
    readonly rules: readonly AgentPackageAuthorPolicyRuleSource[];
  };
  readonly approval?: {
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
  readonly cases: readonly AgentPackageAuthorEvalCaseSource[];
}

export interface AgentPackageAuthorToolSource {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly implementation_type: string;
  readonly risk_level: string;
  readonly effect: string;
  readonly input_schema: string;
  readonly output_schema: string;
  readonly confirmation_required: boolean;
  readonly direct_business_write: boolean;
  readonly idempotency_required: boolean;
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
}

export interface AgentPackageAuthorSourceBundle {
  readonly sourceFormat: "agent_package_author_sources";
  readonly package: AgentPackageAuthorPackageSource;
  readonly agent?: AgentPackageAuthorAgentSource;
  readonly team?: AgentPackageAuthorTeamSource;
  readonly policy: AgentPackageAuthorPolicySource;
  readonly evals: AgentPackageAuthorEvalsSource;
  readonly tools?: AgentPackageAuthorToolsSource;
  readonly context?: AgentPackageAuthorContextSource;
}

export type CompiledAgentPackageAuthorPackageKind = Extract<AgentPackageKind, "agent" | "team">;
