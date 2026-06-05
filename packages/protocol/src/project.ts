import type { JsonObject } from "./json.js";

export type ProjectKind = "coding_project" | "managed_project" | "document_project" | "case_project" | "generic_project";

export type ProjectStatus = "active" | "archived" | "deleted";

export type ProjectSource =
  | { readonly type: "local_fs"; readonly rootPath: string }
  | { readonly type: "object_store"; readonly rootUri: string }
  | { readonly type: "product_api"; readonly rootUri: string }
  | { readonly type: "managed" };

export interface ProjectPolicy {
  readonly allowedAgentPackages?: readonly string[];
  readonly memorySharing: "within_project" | "per_agent_package" | "disabled";
  readonly artifactSharing: "within_project" | "per_agent_package";
  readonly defaultAccessMode: "read_only" | "staged_write" | "read_write";
  readonly confirmation: {
    readonly defaultDecision: "ask" | "manual_review" | "auto_low_risk";
    readonly destructiveWrite: "ask" | "deny";
    readonly shellCommand: "ask" | "deny";
    readonly businessEffect: "ask" | "manual_review";
  };
  readonly capabilities: {
    readonly filesystem: "none" | "read_only" | "staged_write" | "read_write";
    readonly shell: "deny" | "ask" | "allow";
    readonly network: "deny" | "allowlist" | "product_only";
  };
  readonly maxRunDurationSeconds?: number;
  readonly retention?: {
    readonly artifactsDays?: number;
    readonly traceDays?: number;
    readonly scratchDays?: number;
  };
}

export const defaultProjectPolicy: ProjectPolicy = {
  memorySharing: "within_project",
  artifactSharing: "within_project",
  defaultAccessMode: "staged_write",
  confirmation: {
    defaultDecision: "ask",
    destructiveWrite: "ask",
    shellCommand: "ask",
    businessEffect: "ask"
  },
  capabilities: {
    filesystem: "staged_write",
    shell: "deny",
    network: "deny"
  },
  maxRunDurationSeconds: 900
};

export interface ProjectRecord {
  readonly id: string;
  readonly displayName: string;
  readonly kind: ProjectKind;
  readonly status: ProjectStatus;
  readonly source?: ProjectSource;
  readonly defaultWorkspaceId?: string;
  readonly policy: ProjectPolicy;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectWorkspaceConfig {
  readonly source?: ProjectSource;
}

export interface PublicProjectWorkspaceView {
  readonly source?: ProjectSource;
  readonly rootUri: string;
  readonly rootPath?: string;
}

export interface PublicProjectView {
  readonly projectId: string;
  readonly displayName: string;
  readonly kind: ProjectKind;
  readonly status: ProjectStatus;
  readonly workspace?: PublicProjectWorkspaceView;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateProjectRequest {
  readonly displayName: string;
  readonly kind?: ProjectKind;
  readonly workspace?: ProjectWorkspaceConfig;
  readonly policy?: Partial<ProjectPolicy>;
}

export interface ListProjectsRequest {
  readonly source?: ProjectSource;
}

export interface ListProjectsResponse {
  readonly projects: readonly PublicProjectView[];
}

export interface AgentPackageBinding {
  readonly id: string;
  readonly projectId: string;
  readonly packageId: string;
  readonly versionRange?: string;
  readonly enabled: boolean;
  readonly defaultFor?: readonly string[];
  readonly policyOverride?: Partial<ProjectPolicy>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateProjectRunRequest {
  readonly projectId: string;
  readonly agentPackageId: string;
  readonly actorRef: string;
  readonly input: JsonObject;
  readonly contextRefs?: readonly string[];
  readonly requestedPermissions?: readonly JsonObject[];
  readonly callback?: {
    readonly onEvent?: string;
    readonly onResult?: string;
    readonly onBusinessEffectProposal?: string;
  };
  readonly external?: {
    readonly requestRef?: string;
    readonly featureArea?: string;
    readonly labels?: readonly string[];
  };
  readonly idempotencyKey?: string;
}
