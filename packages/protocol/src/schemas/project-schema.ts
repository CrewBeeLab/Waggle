import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const createProjectRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProjectRequest", "waggle.sdk.CreateProjectRequest");
export const createProjectRunRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProjectRunRequest", "waggle.sdk.CreateProjectRunRequest");

export const createProjectRequestJsonSchema = {
  $id: createProjectRequestSchemaDescriptor.id,
  type: "object",
  required: ["displayName"],
  properties: {
    displayName: { type: "string" },
    kind: { enum: ["coding_project", "managed_project", "document_project", "case_project", "generic_project"] },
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
    source: {
      oneOf: [
        { type: "object", required: ["type", "rootPath"], properties: { type: { const: "local_fs" }, rootPath: { type: "string" } } },
        { type: "object", required: ["type", "rootUri"], properties: { type: { const: "object_store" }, rootUri: { type: "string" } } },
        { type: "object", required: ["type", "rootUri"], properties: { type: { const: "product_api" }, rootUri: { type: "string" } } },
        { type: "object", required: ["type"], properties: { type: { const: "managed" } } }
      ]
    },
    workspace: {
      type: "object",
      properties: {
        source: {
          oneOf: [
            { type: "object", required: ["type", "rootPath"], properties: { type: { const: "local_fs" }, rootPath: { type: "string" } } },
            { type: "object", required: ["type", "rootUri"], properties: { type: { const: "object_store" }, rootUri: { type: "string" } } },
            { type: "object", required: ["type", "rootUri"], properties: { type: { const: "product_api" }, rootUri: { type: "string" } } },
            { type: "object", required: ["type"], properties: { type: { const: "managed" } } }
          ]
        }
      }
    },
    policy: { type: "object" }
  }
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
    callback: { type: "object" },
    external: { type: "object" },
    idempotencyKey: { type: "string" }
  }
} satisfies JsonSchema;
