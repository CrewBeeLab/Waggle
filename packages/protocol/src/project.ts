import type { JsonObject } from "./json.js";
import type { RunModelRequest } from "./model.js";
import type { RunProviderRequest } from "./product-integration.js";
import type { RunStatus } from "./run.js";

export type ProjectStatus = "active" | "archived" | "deleted";

export interface ProjectExternalRef {
  readonly provider: string;
  readonly tenantRef?: string;
  readonly projectRef?: string;
  readonly externalRef: string;
}

export type ProjectTemplateId = "desktop-default" | "product-provider-default" | string;

export type FileSystemAdapterKind = "process_local" | "managed_workspace";

export type LegacyFileSystemBindingDriver = "host_local" | "sandbox_virtual";

export type FileSystemBindingDriver = FileSystemAdapterKind | LegacyFileSystemBindingDriver;

export type WorkspacePlacement = "desktop_local" | "docker_managed" | "server_managed" | "docker_bind_mount";

export type ProjectCapabilityBindingStatus = "active" | "disabled";

export interface ProjectCapabilityBindingInput {
  readonly providerId: string;
  readonly providerInstallationId?: string;
  readonly capabilities: readonly string[];
  readonly configRef?: string;
  readonly config?: JsonObject;
  readonly policyOverrides?: JsonObject;
}

export interface ProjectCapabilityBinding {
  readonly id: string;
  readonly projectId: string;
  readonly providerId: string;
  readonly providerInstallationId?: string;
  readonly capabilities: readonly string[];
  readonly configRef?: string;
  readonly config?: JsonObject;
  readonly policyOverrides?: JsonObject;
  readonly status: ProjectCapabilityBindingStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CapabilityDefinition {
  readonly providerId: string;
  readonly displayName: string;
  readonly builtIn: boolean;
  readonly capabilities: readonly string[];
  readonly defaultPolicy?: JsonObject;
  readonly description?: string;
}

export interface CapabilityDefinitionsResponse {
  readonly capabilities: readonly CapabilityDefinition[];
}

export interface ProjectCapabilityBindingsResponse {
  readonly projectId: string;
  readonly bindings: readonly ProjectCapabilityBinding[];
}

export interface ProjectCapabilityBindingResponse {
  readonly projectId: string;
  readonly binding: ProjectCapabilityBinding;
}

export interface ProjectFilesystemResponse {
  readonly projectId: string;
  readonly filesystem: FileSystemBinding;
}

export interface ProjectFilesystemVerificationResponse {
  readonly projectId: string;
  readonly filesystem?: FileSystemBinding;
  readonly verification: JsonObject;
}

export type ProjectFileErrorCode = "denied" | "not_found" | "secret_redacted" | "unavailable";

export interface ProjectFileTreeEntry {
  readonly path: string;
  readonly name: string;
  readonly kind: "file" | "directory" | "other";
  readonly size?: number;
  readonly modifiedAt?: string;
}

export interface ProjectFilesResponse {
  readonly projectId: string;
  readonly path: string;
  readonly entries: readonly ProjectFileTreeEntry[];
  readonly nextCursor?: string;
  readonly truncated: boolean;
}

export interface ProjectFileContentResponse {
  readonly projectId: string;
  readonly path: string;
  readonly content: string;
  readonly encoding: "utf-8";
  readonly contentHash: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly totalLines: number;
  readonly truncated: boolean;
}

export interface CreateProjectCapabilityBindingRequest extends ProjectCapabilityBindingInput {}

export interface PatchProjectCapabilityBindingRequest {
  readonly capabilities?: readonly string[];
  readonly configRef?: string;
  readonly config?: JsonObject;
  readonly policyOverrides?: JsonObject;
  readonly status?: ProjectCapabilityBindingStatus;
}

export interface ProjectTemplate {
  readonly id: ProjectTemplateId;
  readonly version: string;
  readonly displayName: string;
  readonly description: string;
  readonly status: "active" | "deprecated";
  readonly defaultPolicy: ProjectPolicy;
  readonly defaultFilesystem: ProjectFileSystemConfig;
  readonly defaultCapabilityBindings: readonly ProjectCapabilityBindingInput[];
  readonly defaultAgentPackages?: {
    readonly default?: string;
    readonly optional?: readonly string[];
  };
  readonly providerSetupHints?: readonly JsonObject[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectTemplatesResponse {
  readonly templates: readonly ProjectTemplate[];
}

export interface ProjectTemplatePreviewRequest {
  readonly displayName?: string;
  readonly metadata?: ProjectMetadata;
  readonly filesystem?: ProjectFileSystemConfig;
  readonly policy?: Partial<ProjectPolicy>;
  readonly capabilityBindings?: readonly ProjectCapabilityBindingInput[];
}

export interface ProjectTemplatePreviewResponse {
  readonly template: ProjectTemplate;
  readonly project: CreateProjectRequest;
  readonly policy: ProjectPolicy;
  readonly filesystem: ProjectFileSystemConfig;
  readonly capabilityBindings: readonly ProjectCapabilityBindingInput[];
  readonly metadata: ProjectMetadata;
}

export interface ProjectFileSystemConfig {
  readonly driver: FileSystemBindingDriver;
  readonly placement?: WorkspacePlacement;
  readonly rootRef?: string;
  readonly displayPath?: string;
  readonly containerPath?: string;
  readonly accessMode?: "read_only" | "staged_write" | "read_write";
  readonly shellMode?: "deny" | "ask" | "allow";
}

export interface FileSystemBinding {
  readonly id: string;
  readonly projectId: string;
  readonly capabilityProviderId: "waggle.filesystem";
  readonly driver: FileSystemBindingDriver;
  readonly placement?: WorkspacePlacement;
  readonly rootRef?: string;
  readonly displayPath?: string;
  readonly containerPath?: string;
  readonly canonicalRoot?: string;
  readonly stateRootRef: string;
  readonly accessMode: "read_only" | "staged_write" | "read_write";
  readonly shellMode?: "deny" | "ask" | "allow";
  readonly secretPolicyRef: string;
  readonly retentionPolicyRef: string;
  readonly status: "active" | "disabled";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type PublicProjectWorkspaceClassification = "local_folder" | "managed_workspace" | "product_workspace" | "unavailable";

export interface PublicProjectWorkspaceSummary {
  readonly classification: PublicProjectWorkspaceClassification;
  readonly displayPath?: string;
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

export const waggleFilesystemCapabilities = [
  "workspace.tree",
  "workspace.read",
  "workspace.search",
  "workspace.glob",
  "workspace.patch",
  "workspace.diff",
  "workspace.artifact.create"
] as const;

export const builtinCapabilityDefinitions: readonly CapabilityDefinition[] = [
  {
    providerId: "waggle.runtime",
    displayName: "Waggle Runtime Governance",
    builtIn: true,
    capabilities: ["tool_proxy", "model_gateway", "event_sink"],
    description: "Core governed runtime capabilities available to AgentRuns through Waggle Control Plane."
  },
  {
    providerId: "waggle.filesystem",
    displayName: "Waggle Filesystem",
    builtIn: true,
    capabilities: waggleFilesystemCapabilities,
    description: "Project default filesystem for scratch, artifacts, patches, context, and evidence."
  },
  {
    providerId: "waggle.shell",
    displayName: "Waggle Shell",
    builtIn: true,
    capabilities: ["shell.exec"],
    defaultPolicy: { defaultDecision: "ask", dangerousCommands: "deny" },
    description: "Direct Mode shell execution capability. Product Mode should deny by default."
  },
  {
    providerId: "waggle.desktop-confirmation",
    displayName: "Waggle Desktop Confirmation",
    builtIn: true,
    capabilities: ["direct.permission.ask", "direct.diff.review"],
    description: "Direct Mode permission ask and diff review capability."
  },
  {
    providerId: "waggle.project-memory",
    displayName: "Waggle Project Memory",
    builtIn: true,
    capabilities: ["memory.read", "memory.write_proposal"],
    description: "Project-scoped memory read and write-proposal capability."
  }
];

const templateClock = "2026-06-07T00:00:00.000Z";

export const builtinProjectTemplates: readonly ProjectTemplate[] = [
  {
    id: "desktop-default",
    version: "1.0.0",
    displayName: "Desktop / CLI default",
    description: "Direct Mode template for Waggle Desktop, CLI, and local task agents.",
    status: "active",
    defaultPolicy: {
      ...defaultProjectPolicy,
      confirmation: { ...defaultProjectPolicy.confirmation, defaultDecision: "ask", shellCommand: "ask", businessEffect: "ask" },
      capabilities: { filesystem: "staged_write", shell: "ask", network: "deny" }
    },
    defaultFilesystem: { driver: "managed_workspace", accessMode: "staged_write", shellMode: "ask" },
    defaultCapabilityBindings: [
      { providerId: "waggle.runtime", capabilities: ["tool_proxy", "model_gateway", "event_sink"] },
      { providerId: "waggle.filesystem", capabilities: waggleFilesystemCapabilities },
      { providerId: "waggle.shell", capabilities: ["shell.exec"], policyOverrides: { defaultDecision: "ask", dangerousCommands: "deny" } },
      { providerId: "waggle.desktop-confirmation", capabilities: ["direct.permission.ask", "direct.diff.review"] }
    ],
    defaultAgentPackages: { default: "waggle.general-task-agent", optional: ["waggle.coding-agent", "crewbee.coding-team"] },
    createdAt: templateClock,
    updatedAt: templateClock
  },
  {
    id: "product-provider-default",
    version: "1.0.0",
    displayName: "Product Provider default",
    description: "Product-integrated Mode template for external products with product-owned confirmation.",
    status: "active",
    defaultPolicy: {
      ...defaultProjectPolicy,
      confirmation: { ...defaultProjectPolicy.confirmation, defaultDecision: "manual_review", destructiveWrite: "deny", shellCommand: "deny", businessEffect: "manual_review" },
      capabilities: { filesystem: "staged_write", shell: "deny", network: "deny" }
    },
    defaultFilesystem: { driver: "managed_workspace", accessMode: "staged_write", shellMode: "deny" },
    defaultCapabilityBindings: [
      { providerId: "waggle.runtime", capabilities: ["tool_proxy", "model_gateway", "event_sink"] },
      { providerId: "waggle.filesystem", capabilities: waggleFilesystemCapabilities },
      { providerId: "waggle.project-memory", capabilities: ["memory.read", "memory.write_proposal"] }
    ],
    defaultAgentPackages: { default: "product.default-agent-package" },
    providerSetupHints: [{ kind: "provider_availability", message: "Bind product ProviderInstallations through /waggle/v1/provider-availability before product runs." }],
    createdAt: templateClock,
    updatedAt: templateClock
  }
];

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

export type ProjectArtifactKind = "document" | "data" | "image" | "archive" | "binary" | "unknown";
export type ProjectArtifactStatus = "available" | "missing" | "unavailable";
export type ProjectArtifactPreviewMode = "safe_text" | "download_only" | "unavailable";
export type ProjectArtifactContentPurpose = "preview" | "download";

export interface ProjectArtifactPreviewPolicy {
  readonly mode: ProjectArtifactPreviewMode;
  readonly maxBytes?: number;
  readonly activeContent: "blocked";
  readonly scripts: "blocked";
  readonly externalResources: "blocked";
}

export interface ProjectArtifactProvenance {
  readonly agentPackage?: {
    readonly id: string;
    readonly version: string;
    readonly displayName?: string;
    readonly agentId?: string;
  };
  readonly runSummary: {
    readonly status: RunStatus;
    readonly createdAt: string;
    readonly completedAt?: string;
  };
  readonly runRef: { readonly runId: string };
  readonly toolCallRef: { readonly runId: string; readonly toolCallId: string };
  readonly evidenceRef: { readonly runId: string; readonly artifactId: string };
  readonly diffRef?: { readonly runId: string; readonly diffId: string };
}

export interface ProjectArtifactView {
  readonly artifactId: string;
  readonly projectId: string;
  readonly runId: string;
  readonly toolCallId: string;
  readonly path: string;
  readonly displayName: string;
  readonly kind: ProjectArtifactKind;
  readonly mediaType?: string;
  readonly sizeBytes?: number;
  readonly revision: number;
  readonly status: ProjectArtifactStatus;
  readonly preview: ProjectArtifactPreviewPolicy;
  readonly download: {
    readonly available: boolean;
    readonly maxChunkBytes: number;
  };
  readonly provenance: ProjectArtifactProvenance;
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
  readonly truncated: boolean;
  readonly nextCursor?: string;
}

export interface ProjectArtifactContentRange {
  readonly offset: number;
  readonly endOffset: number;
  readonly length: number;
  readonly totalBytes: number;
  readonly truncated: boolean;
  readonly nextOffset?: number;
}

export interface ProjectArtifactContentResponse {
  readonly projectId: string;
  readonly artifactId: string;
  readonly displayName: string;
  readonly kind: ProjectArtifactKind;
  readonly mediaType: string;
  readonly revision: number;
  readonly purpose: ProjectArtifactContentPurpose;
  readonly encoding: "base64";
  readonly content: string;
  readonly contentHash: string;
  readonly range: ProjectArtifactContentRange;
  readonly contentDisposition: {
    readonly type: "inline" | "attachment";
    readonly filename: string;
  };
  readonly security: {
    readonly rendering: "text_only" | "download_only";
    readonly activeContent: "blocked";
    readonly scripts: "blocked";
    readonly externalResources: "blocked";
  };
}

export interface PublicProjectView {
  readonly projectId: string;
  readonly displayName: string;
  readonly status: ProjectStatus;
  readonly workspaceSummary?: PublicProjectWorkspaceSummary;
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
  readonly capabilityBindings?: readonly ProjectCapabilityBindingInput[];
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
  readonly defaultAgentId?: string;
  readonly policyOverride?: Partial<ProjectPolicy>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateProjectRunRequest {
  readonly projectId?: string;
  readonly project?: CreateProjectRequest;
  readonly agentPackageId?: string;
  readonly agentPackageVersion?: string;
  readonly agentId?: string;
  readonly actorRef: string;
  readonly input: JsonObject;
  readonly contextRefs?: readonly string[];
  readonly requestedPermissions?: readonly JsonObject[];
  readonly providerRequest?: RunProviderRequest;
  readonly modelRequest?: RunModelRequest;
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
