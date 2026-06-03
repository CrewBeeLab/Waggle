import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const agentSessionRecordSchemaDescriptor = createSdkSchemaDescriptor("AgentSessionRecord", "waggle.sdk.AgentSessionRecord");

export const agentSessionRecordJsonSchema = {
  $id: agentSessionRecordSchemaDescriptor.id,
  type: "object",
  required: ["id", "productId", "productSessionId", "workspaceId", "actorUserId", "packageRef", "status", "environmentId", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string" },
    projectId: { type: "string" },
    productId: { type: "string" },
    productSessionId: { type: "string" },
    workspaceId: { type: "string" },
    actorUserId: { type: "string" },
    packageRef: { type: "object", required: ["id", "version"], properties: { id: { type: "string" }, version: { type: "string" } } },
    status: { enum: ["active", "idle", "closed", "archived"] },
    environmentId: { type: "string" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  }
} satisfies JsonSchema;
