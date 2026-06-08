import type { JsonObject } from "./json.js";
import type { RunProviderRequest } from "./product-integration.js";

export type ProjectStatus = "active" | "archived" | "deleted";

export interface ProjectExternalRef {
  readonly provider: string;
  readonly tenantRef?: string;
  readonly projectRef?: string;
  readonly externalRef: string;
}

export type ProjectTemplateId = "desktop-default" | "product-provider-default" | string;

export type FileSystemBindingDriver = "host_local" | "sandbox_virtual";

export interface ProjectFileSystemConfig {
  readonly driver: FileSystemBindingDriver;
  readonly rootRef?: string;
  readonly accessMode?: "read_only" | "staged_write" | "read_write";
}

export interface FileSystemBinding {
  readonly id: string;
  readonly projectId: string;
  readonly capabilityProviderId: "waggle.filesystem";
  readonly driver: FileSystemBindingDriver;
  readonly rootRef?: string;
  readonly canonicalRoot?: string;
  readonly stateRootRef: string;
  readonly accessMode: "read_only" | "staged_write" | "read_write";
  readonly secretPolicyRef: string;
  readonly retentionPolicyRef: string;
  readonly status: "active" | "disabled";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectMetadata {
  readonly labels?: readonly string[];
  readonly createdFromTemplate?: string;
  readonly productFamily?: string;
  readonly [key: string]: unknown;
}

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
  readonly status: ProjectStatus;
  readonly external?: ProjectExternalRef;
  readonly defaultWorkspaceId?: string;
  readonly policy: ProjectPolicy;
  readonly metadata?: ProjectMetadata;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectArtifactView {
  readonly artifactId: string;
  readonly projectId: string;
  readonly runId: string;
  readonly toolCallId: string;
  readonly path: string;
  readonly packageRef?: {
    readonly id: string;
    readonly version: string;
  };
  readonly contentHash?: string;
  readonly createdAt: string;
}

export interface ProjectArtifactsResponse {
  readonly projectId: string;
  readonly artifacts: readonly ProjectArtifactView[];
}

export interface PublicProjectView {
  readonly projectId: string;
  readonly displayName: string;
  readonly status: ProjectStatus;
  readonly external?: ProjectExternalRef;
  readonly metadata?: ProjectMetadata;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateProjectRequest {
  readonly displayName: string;
  readonly externalRef?: string;
  readonly external?: Partial<ProjectExternalRef>;
  readonly templateId?: ProjectTemplateId;
  readonly metadata?: ProjectMetadata;
  readonly filesystem?: ProjectFileSystemConfig;
  readonly policy?: Partial<ProjectPolicy>;
}

export interface PatchProjectRequest {
  readonly displayName?: string;
  readonly status?: Extract<ProjectStatus, "active" | "archived">;
  readonly externalRef?: string;
  readonly external?: Partial<ProjectExternalRef>;
  readonly metadata?: ProjectMetadata;
  readonly policy?: Partial<ProjectPolicy>;
}

export interface ListProjectsRequest {}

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
  readonly projectId?: string;
  readonly project?: CreateProjectRequest;
  readonly agentPackageId: string;
  readonly actorRef: string;
  readonly input: JsonObject;
  readonly contextRefs?: readonly string[];
  readonly requestedPermissions?: readonly JsonObject[];
  readonly providerRequest?: RunProviderRequest;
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
