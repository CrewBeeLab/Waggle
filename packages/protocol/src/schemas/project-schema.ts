import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";
import { runProviderRequestSchemaDescriptor } from "./provider-schema.js";

export const createProjectRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProjectRequest", "waggle.sdk.CreateProjectRequest");
export const createProjectRunRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProjectRunRequest", "waggle.sdk.CreateProjectRunRequest");
export const projectArtifactViewSchemaDescriptor = createSdkSchemaDescriptor("ProjectArtifactView", "waggle.sdk.ProjectArtifactView");
export const projectArtifactsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectArtifactsResponse", "waggle.sdk.ProjectArtifactsResponse");
export const projectArtifactContentResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectArtifactContentResponse", "waggle.sdk.ProjectArtifactContentResponse");
export const fileSystemBindingSchemaDescriptor = createSdkSchemaDescriptor("FileSystemBinding", "waggle.sdk.FileSystemBinding");
export const projectTemplateSchemaDescriptor = createSdkSchemaDescriptor("ProjectTemplate", "waggle.sdk.ProjectTemplate");
export const projectTemplatesResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectTemplatesResponse", "waggle.sdk.ProjectTemplatesResponse");
export const projectTemplatePreviewRequestSchemaDescriptor = createSdkSchemaDescriptor("ProjectTemplatePreviewRequest", "waggle.sdk.ProjectTemplatePreviewRequest");
export const projectTemplatePreviewResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectTemplatePreviewResponse", "waggle.sdk.ProjectTemplatePreviewResponse");
export const projectCapabilityBindingSchemaDescriptor = createSdkSchemaDescriptor("ProjectCapabilityBinding", "waggle.sdk.ProjectCapabilityBinding");
export const createProjectCapabilityBindingRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProjectCapabilityBindingRequest", "waggle.sdk.CreateProjectCapabilityBindingRequest");
export const patchProjectCapabilityBindingRequestSchemaDescriptor = createSdkSchemaDescriptor("PatchProjectCapabilityBindingRequest", "waggle.sdk.PatchProjectCapabilityBindingRequest");
export const projectCapabilityBindingsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectCapabilityBindingsResponse", "waggle.sdk.ProjectCapabilityBindingsResponse");
export const projectCapabilityBindingResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectCapabilityBindingResponse", "waggle.sdk.ProjectCapabilityBindingResponse");
export const projectFilesystemResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectFilesystemResponse", "waggle.sdk.ProjectFilesystemResponse");
export const projectFilesystemVerificationResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectFilesystemVerificationResponse", "waggle.sdk.ProjectFilesystemVerificationResponse");
export const projectFilesResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectFilesResponse", "waggle.sdk.ProjectFilesResponse");
export const projectFileContentResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectFileContentResponse", "waggle.sdk.ProjectFileContentResponse");
export const capabilityDefinitionsResponseSchemaDescriptor = createSdkSchemaDescriptor("CapabilityDefinitionsResponse", "waggle.sdk.CapabilityDefinitionsResponse");
export const publicProjectWorkspaceSummarySchemaDescriptor = createSdkSchemaDescriptor("PublicProjectWorkspaceSummary", "waggle.sdk.PublicProjectWorkspaceSummary");
export const publicProjectViewSchemaDescriptor = createSdkSchemaDescriptor("PublicProjectView", "waggle.sdk.PublicProjectView");
export const listProjectsResponseSchemaDescriptor = createSdkSchemaDescriptor("ListProjectsResponse", "waggle.sdk.ListProjectsResponse");

const projectFilesystemConfigSchema = {
  type: "object",
  required: ["driver"],
  properties: {
    driver: { enum: ["process_local", "managed_workspace", "host_local", "sandbox_virtual"] },
    placement: { enum: ["desktop_local", "docker_managed", "server_managed", "docker_bind_mount"] },
    rootRef: { type: "string" },
    displayPath: { type: "string" },
    containerPath: { type: "string" },
    shellMode: { enum: ["deny", "ask", "allow"] },
    accessMode: { enum: ["read_only", "staged_write", "read_write"] }
  },
  additionalProperties: false
} satisfies JsonSchema;

const projectCapabilityBindingInputSchema = {
  type: "object",
  required: ["providerId", "capabilities"],
  properties: {
    providerId: { type: "string" },
    providerInstallationId: { type: "string" },
    capabilities: { type: "array", items: { type: "string" } },
    configRef: { type: "string" },
    config: { type: "object" },
    policyOverrides: { type: "object" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const createProjectRequestJsonSchema = {
  $id: createProjectRequestSchemaDescriptor.id,
  type: "object",
  required: ["displayName"],
  properties: {
    displayName: { type: "string" },
    externalRef: { type: "string" },
    external: {
      type: "object",
      properties: {
        provider: { type: "string" },
        tenantRef: { type: "string" },
        projectRef: { type: "string" },
        externalRef: { type: "string" }
      }
    },
    templateId: { type: "string" },
    metadata: { type: "object" },
    filesystem: projectFilesystemConfigSchema,
    capabilityBindings: { type: "array", items: projectCapabilityBindingInputSchema },
    policy: { type: "object" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const publicProjectWorkspaceSummaryJsonSchema = {
  $id: publicProjectWorkspaceSummarySchemaDescriptor.id,
  type: "object",
  required: ["classification"],
  properties: {
    classification: { enum: ["local_folder", "managed_workspace", "product_workspace", "unavailable"] },
    displayPath: { type: "string" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const publicProjectViewJsonSchema = {
  $id: publicProjectViewSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "displayName", "status", "createdAt", "updatedAt"],
  properties: {
    projectId: { type: "string" },
    displayName: { type: "string" },
    status: { enum: ["active", "archived", "deleted"] },
    workspaceSummary: { $ref: publicProjectWorkspaceSummarySchemaDescriptor.id },
    external: {
      type: "object",
      required: ["provider", "externalRef"],
      properties: {
        provider: { type: "string" },
        tenantRef: { type: "string" },
        projectRef: { type: "string" },
        externalRef: { type: "string" }
      },
      additionalProperties: false
    },
    metadata: { type: "object" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const listProjectsResponseJsonSchema = {
  $id: listProjectsResponseSchemaDescriptor.id,
  type: "object",
  required: ["projects"],
  properties: {
    projects: { type: "array", items: { $ref: publicProjectViewSchemaDescriptor.id } }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const createProjectCapabilityBindingRequestJsonSchema = {
  $id: createProjectCapabilityBindingRequestSchemaDescriptor.id,
  ...projectCapabilityBindingInputSchema
} satisfies JsonSchema;

export const patchProjectCapabilityBindingRequestJsonSchema = {
  $id: patchProjectCapabilityBindingRequestSchemaDescriptor.id,
  type: "object",
  properties: {
    capabilities: { type: "array", items: { type: "string" } },
    configRef: { type: "string" },
    config: { type: "object" },
    policyOverrides: { type: "object" },
    status: { enum: ["active", "disabled"] }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectCapabilityBindingJsonSchema = {
  $id: projectCapabilityBindingSchemaDescriptor.id,
  type: "object",
  required: ["id", "projectId", "providerId", "capabilities", "status", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string" },
    projectId: { type: "string" },
    providerId: { type: "string" },
    providerInstallationId: { type: "string" },
    capabilities: { type: "array", items: { type: "string" } },
    configRef: { type: "string" },
    config: { type: "object" },
    policyOverrides: { type: "object" },
    status: { enum: ["active", "disabled"] },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectCapabilityBindingsResponseJsonSchema = {
  $id: projectCapabilityBindingsResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "bindings"],
  properties: {
    projectId: { type: "string" },
    bindings: { type: "array", items: { $ref: projectCapabilityBindingSchemaDescriptor.id } }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectCapabilityBindingResponseJsonSchema = {
  $id: projectCapabilityBindingResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "binding"],
  properties: {
    projectId: { type: "string" },
    binding: { $ref: projectCapabilityBindingSchemaDescriptor.id }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectFilesystemResponseJsonSchema = {
  $id: projectFilesystemResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "filesystem"],
  properties: {
    projectId: { type: "string" },
    filesystem: { $ref: fileSystemBindingSchemaDescriptor.id }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectFilesystemVerificationResponseJsonSchema = {
  $id: projectFilesystemVerificationResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "verification"],
  properties: {
    projectId: { type: "string" },
    filesystem: { $ref: fileSystemBindingSchemaDescriptor.id },
    verification: { type: "object" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectFilesResponseJsonSchema = {
  $id: projectFilesResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "path", "entries", "truncated"],
  properties: {
    projectId: { type: "string" },
    path: { type: "string" },
    entries: {
      type: "array",
      maxItems: 500,
      items: {
        type: "object",
        required: ["path", "name", "kind"],
        properties: {
          path: { type: "string" },
          name: { type: "string" },
          kind: { enum: ["file", "directory", "other"] },
          size: { type: "number" },
          modifiedAt: { type: "string" }
        },
        additionalProperties: false
      }
    },
    nextCursor: { type: "string" },
    truncated: { type: "boolean" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectFileContentResponseJsonSchema = {
  $id: projectFileContentResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "path", "content", "encoding", "contentHash", "startLine", "endLine", "totalLines", "truncated"],
  properties: {
    projectId: { type: "string" },
    path: { type: "string" },
    content: { type: "string" },
    encoding: { const: "utf-8" },
    contentHash: { type: "string" },
    startLine: { type: "number" },
    endLine: { type: "number" },
    totalLines: { type: "number" },
    truncated: { type: "boolean" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const capabilityDefinitionsResponseJsonSchema = {
  $id: capabilityDefinitionsResponseSchemaDescriptor.id,
  type: "object",
  required: ["capabilities"],
  properties: {
    capabilities: {
      type: "array",
      items: {
        type: "object",
        required: ["providerId", "displayName", "builtIn", "capabilities"],
        properties: {
          providerId: { type: "string" },
          displayName: { type: "string" },
          builtIn: { type: "boolean" },
          capabilities: { type: "array", items: { type: "string" } },
          defaultPolicy: { type: "object" },
          description: { type: "string" }
        },
        additionalProperties: false
      }
    }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectTemplateJsonSchema = {
  $id: projectTemplateSchemaDescriptor.id,
  type: "object",
  required: ["id", "version", "displayName", "description", "status", "defaultPolicy", "defaultFilesystem", "defaultCapabilityBindings", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string" },
    version: { type: "string" },
    displayName: { type: "string" },
    description: { type: "string" },
    status: { enum: ["active", "deprecated"] },
    defaultPolicy: { type: "object" },
    defaultFilesystem: projectFilesystemConfigSchema,
    defaultCapabilityBindings: { type: "array", items: projectCapabilityBindingInputSchema },
    defaultAgentPackages: { type: "object" },
    providerSetupHints: { type: "array", items: { type: "object" } },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectTemplatesResponseJsonSchema = {
  $id: projectTemplatesResponseSchemaDescriptor.id,
  type: "object",
  required: ["templates"],
  properties: { templates: { type: "array", items: { $ref: projectTemplateSchemaDescriptor.id } } },
  additionalProperties: false
} satisfies JsonSchema;

export const projectTemplatePreviewRequestJsonSchema = {
  $id: projectTemplatePreviewRequestSchemaDescriptor.id,
  type: "object",
  properties: {
    displayName: { type: "string" },
    metadata: { type: "object" },
    filesystem: projectFilesystemConfigSchema,
    policy: { type: "object" },
    capabilityBindings: { type: "array", items: projectCapabilityBindingInputSchema }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectTemplatePreviewResponseJsonSchema = {
  $id: projectTemplatePreviewResponseSchemaDescriptor.id,
  type: "object",
  required: ["template", "project", "policy", "filesystem", "capabilityBindings", "metadata"],
  properties: {
    template: { $ref: projectTemplateSchemaDescriptor.id },
    project: { $ref: createProjectRequestSchemaDescriptor.id },
    policy: { type: "object" },
    filesystem: projectFilesystemConfigSchema,
    capabilityBindings: { type: "array", items: projectCapabilityBindingInputSchema },
    metadata: { type: "object" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const fileSystemBindingJsonSchema = {
  $id: fileSystemBindingSchemaDescriptor.id,
  type: "object",
  required: ["id", "projectId", "capabilityProviderId", "driver", "stateRootRef", "accessMode", "secretPolicyRef", "retentionPolicyRef", "status", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string" },
    projectId: { type: "string" },
    capabilityProviderId: { const: "waggle.filesystem" },
    driver: { enum: ["process_local", "managed_workspace", "host_local", "sandbox_virtual"] },
    placement: { enum: ["desktop_local", "docker_managed", "server_managed", "docker_bind_mount"] },
    rootRef: { type: "string" },
    displayPath: { type: "string" },
    containerPath: { type: "string" },
    canonicalRoot: { type: "string" },
    stateRootRef: { type: "string" },
    shellMode: { enum: ["deny", "ask", "allow"] },
    accessMode: { enum: ["read_only", "staged_write", "read_write"] },
    secretPolicyRef: { type: "string" },
    retentionPolicyRef: { type: "string" },
    status: { enum: ["active", "disabled"] },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const createProjectRunRequestJsonSchema = {
  $id: createProjectRunRequestSchemaDescriptor.id,
  type: "object",
  required: ["actorRef", "input"],
  properties: {
    projectId: { type: "string" },
    project: { $ref: createProjectRequestSchemaDescriptor.id },
    agentPackageId: { type: "string" },
    agentPackageVersion: { type: "string" },
    agentId: { type: "string" },
    actorRef: { type: "string" },
    input: { type: "object" },
    contextRefs: { type: "array", items: { type: "string" } },
    requestedPermissions: { type: "array", items: { type: "object" } },
    providerRequest: { $ref: runProviderRequestSchemaDescriptor.id },
    modelRequest: {
      type: "object",
      properties: {
        providerId: { type: "string" },
        modelId: { type: "string" },
        smallModelId: { type: "string" },
        baseUrl: { type: "string" },
        settings: { type: "object" },
        credential: {
          oneOf: [
            { type: "object", required: ["type", "secretRef"], properties: { type: { const: "secret_ref" }, secretRef: { type: "string" } }, additionalProperties: false },
            { type: "object", required: ["type", "envKey"], properties: { type: { const: "env_ref" }, envKey: { type: "string" } }, additionalProperties: false },
            { type: "object", required: ["type", "apiKey", "persist"], properties: { type: { const: "inline_api_key" }, apiKey: { type: "string" }, persist: { const: false }, ttlSeconds: { type: "number" } }, additionalProperties: false }
          ]
        },
        reason: { type: "string" }
      },
      additionalProperties: false
    },
    callback: { type: "object" },
    external: { type: "object" },
    idempotencyKey: { type: "string" }
  }
} satisfies JsonSchema;

export const projectArtifactViewJsonSchema = {
  $id: projectArtifactViewSchemaDescriptor.id,
  type: "object",
  required: ["artifactId", "projectId", "runId", "toolCallId", "path", "displayName", "kind", "revision", "status", "preview", "download", "provenance", "createdAt"],
  properties: {
    artifactId: { type: "string" },
    projectId: { type: "string" },
    runId: { type: "string" },
    toolCallId: { type: "string" },
    path: { type: "string" },
    displayName: { type: "string" },
    kind: { enum: ["document", "data", "image", "archive", "binary", "unknown"] },
    mediaType: { type: "string" },
    sizeBytes: { type: "integer", minimum: 0 },
    revision: { type: "integer", minimum: 1 },
    status: { enum: ["available", "missing", "unavailable"] },
    preview: {
      type: "object",
      required: ["mode", "activeContent", "scripts", "externalResources"],
      properties: {
        mode: { enum: ["safe_text", "download_only", "unavailable"] },
        maxBytes: { type: "integer", minimum: 1 },
        activeContent: { const: "blocked" },
        scripts: { const: "blocked" },
        externalResources: { const: "blocked" }
      },
      additionalProperties: false
    },
    download: {
      type: "object",
      required: ["available", "maxChunkBytes"],
      properties: {
        available: { type: "boolean" },
        maxChunkBytes: { type: "integer", minimum: 1 }
      },
      additionalProperties: false
    },
    provenance: {
      type: "object",
      required: ["runSummary", "runRef", "toolCallRef", "evidenceRef"],
      properties: {
        agentPackage: {
          type: "object",
          required: ["id", "version"],
          properties: { id: { type: "string" }, version: { type: "string" }, displayName: { type: "string" }, agentId: { type: "string" } },
          additionalProperties: false
        },
        runSummary: {
          type: "object",
          required: ["status", "createdAt"],
          properties: {
            status: { enum: ["created", "project_resolved", "workspace_resolved", "session_resolved", "package_loaded", "permission_boundary_compiled", "workspace_view_created", "context_packed", "worker_scheduled", "running", "waiting_for_tool", "waiting_for_confirmation", "succeeded", "failed", "cancelled", "expired"] },
            createdAt: { type: "string" },
            completedAt: { type: "string" }
          },
          additionalProperties: false
        },
        runRef: { type: "object", required: ["runId"], properties: { runId: { type: "string" } }, additionalProperties: false },
        toolCallRef: { type: "object", required: ["runId", "toolCallId"], properties: { runId: { type: "string" }, toolCallId: { type: "string" } }, additionalProperties: false },
        evidenceRef: { type: "object", required: ["runId", "artifactId"], properties: { runId: { type: "string" }, artifactId: { type: "string" } }, additionalProperties: false },
        diffRef: { type: "object", required: ["runId", "diffId"], properties: { runId: { type: "string" }, diffId: { type: "string" } }, additionalProperties: false }
      },
      additionalProperties: false
    },
    packageRef: { type: "object", required: ["id", "version"], properties: { id: { type: "string" }, version: { type: "string" } }, additionalProperties: false },
    contentHash: { type: "string" },
    createdAt: { type: "string" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectArtifactsResponseJsonSchema = {
  $id: projectArtifactsResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "artifacts", "truncated"],
  properties: {
    projectId: { type: "string" },
    artifacts: { type: "array", items: { $ref: projectArtifactViewSchemaDescriptor.id } },
    truncated: { type: "boolean" },
    nextCursor: { type: "string" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectArtifactContentResponseJsonSchema = {
  $id: projectArtifactContentResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "artifactId", "displayName", "kind", "mediaType", "revision", "purpose", "encoding", "content", "contentHash", "range", "contentDisposition", "security"],
  properties: {
    projectId: { type: "string" },
    artifactId: { type: "string" },
    displayName: { type: "string" },
    kind: { enum: ["document", "data", "image", "archive", "binary", "unknown"] },
    mediaType: { type: "string" },
    revision: { type: "integer", minimum: 1 },
    purpose: { enum: ["preview", "download"] },
    encoding: { const: "base64" },
    content: { type: "string", contentEncoding: "base64" },
    contentHash: { type: "string" },
    range: {
      type: "object",
      required: ["offset", "endOffset", "length", "totalBytes", "truncated"],
      properties: {
        offset: { type: "integer", minimum: 0 },
        endOffset: { type: "integer", minimum: -1 },
        length: { type: "integer", minimum: 0 },
        totalBytes: { type: "integer", minimum: 0 },
        truncated: { type: "boolean" },
        nextOffset: { type: "integer", minimum: 0 }
      },
      additionalProperties: false
    },
    contentDisposition: {
      type: "object",
      required: ["type", "filename"],
      properties: { type: { enum: ["inline", "attachment"] }, filename: { type: "string" } },
      additionalProperties: false
    },
    security: {
      type: "object",
      required: ["rendering", "activeContent", "scripts", "externalResources"],
      properties: {
        rendering: { enum: ["text_only", "download_only"] },
        activeContent: { const: "blocked" },
        scripts: { const: "blocked" },
        externalResources: { const: "blocked" }
      },
      additionalProperties: false
    }
  },
  additionalProperties: false
} satisfies JsonSchema;
