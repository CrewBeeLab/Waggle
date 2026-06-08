import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";
import { runProviderRequestSchemaDescriptor } from "./provider-schema.js";

export const createProjectRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProjectRequest", "waggle.sdk.CreateProjectRequest");
export const createProjectRunRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProjectRunRequest", "waggle.sdk.CreateProjectRunRequest");
export const projectArtifactViewSchemaDescriptor = createSdkSchemaDescriptor("ProjectArtifactView", "waggle.sdk.ProjectArtifactView");
export const projectArtifactsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectArtifactsResponse", "waggle.sdk.ProjectArtifactsResponse");
export const fileSystemBindingSchemaDescriptor = createSdkSchemaDescriptor("FileSystemBinding", "waggle.sdk.FileSystemBinding");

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
    filesystem: {
      type: "object",
      properties: {
        driver: { enum: ["host_local", "sandbox_virtual"] },
        rootRef: { type: "string" },
        accessMode: { enum: ["read_only", "staged_write", "read_write"] }
      }
    },
    policy: { type: "object" }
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
    driver: { enum: ["host_local", "sandbox_virtual"] },
    rootRef: { type: "string" },
    canonicalRoot: { type: "string" },
    stateRootRef: { type: "string" },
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
  required: ["agentPackageId", "actorRef", "input"],
  properties: {
    projectId: { type: "string" },
    project: { $ref: createProjectRequestSchemaDescriptor.id },
    agentPackageId: { type: "string" },
    actorRef: { type: "string" },
    input: { type: "object" },
    contextRefs: { type: "array", items: { type: "string" } },
    requestedPermissions: { type: "array", items: { type: "object" } },
    providerRequest: { $ref: runProviderRequestSchemaDescriptor.id },
    callback: { type: "object" },
    external: { type: "object" },
    idempotencyKey: { type: "string" }
  }
} satisfies JsonSchema;

export const projectArtifactViewJsonSchema = {
  $id: projectArtifactViewSchemaDescriptor.id,
  type: "object",
  required: ["artifactId", "projectId", "runId", "toolCallId", "path", "createdAt"],
  properties: {
    artifactId: { type: "string" },
    projectId: { type: "string" },
    runId: { type: "string" },
    toolCallId: { type: "string" },
    path: { type: "string" },
    packageRef: { type: "object", required: ["id", "version"], properties: { id: { type: "string" }, version: { type: "string" } }, additionalProperties: false },
    contentHash: { type: "string" },
    createdAt: { type: "string" }
  },
  additionalProperties: false
} satisfies JsonSchema;

export const projectArtifactsResponseJsonSchema = {
  $id: projectArtifactsResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "artifacts"],
  properties: {
    projectId: { type: "string" },
    artifacts: { type: "array", items: { $ref: projectArtifactViewSchemaDescriptor.id } }
  },
  additionalProperties: false
} satisfies JsonSchema;
