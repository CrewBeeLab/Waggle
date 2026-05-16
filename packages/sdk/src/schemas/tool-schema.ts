import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const toolDefinitionSchemaDescriptor = createSdkSchemaDescriptor("ToolDefinition", "beeloop.sdk.ToolDefinition.v0.3");

export const toolDefinitionJsonSchema = {
  $id: toolDefinitionSchemaDescriptor.id,
  type: "object",
  required: ["name", "version", "description", "inputSchema", "outputSchema", "requiredScope", "riskLevel", "confirmationRequired", "allowedAgents", "allowedModes", "resourceScopes", "implementationEndpoint", "auditPolicy", "timeoutMs", "retryPolicy", "effect", "directBusinessWrite"],
  properties: {
    name: { type: "string" },
    version: { type: "string" },
    description: { type: "string" },
    inputSchema: { type: "object" },
    outputSchema: { type: "object" },
    implementationType: { enum: ["product_api", "beeloop_builtin", "external_adapter"] },
    endpoint: { type: "string" },
    requiredScope: { type: "string" },
    riskLevel: { enum: ["low", "medium", "high", "critical", "system"] },
    confirmationRequired: { type: "boolean" },
    allowedAgents: { type: "array" },
    allowedModes: { type: "array" },
    resourceScopes: { type: "array" },
    implementationEndpoint: { type: "string" },
    auditPolicy: { type: "string" },
    timeoutMs: { type: "number" },
    retryPolicy: { type: "object", required: ["maxAttempts"], properties: { maxAttempts: { type: "integer" } } },
    idempotency: { type: "object", required: ["required", "keyFields"], properties: { required: { type: "boolean" }, keyFields: { type: "array", items: { type: "string" } } } },
    rateLimit: { type: "object", required: ["perRun", "perMinute"], properties: { perRun: { type: "integer" }, perMinute: { type: "integer" } } },
    audit: { type: "object", required: ["level", "redactFields"], properties: { level: { enum: ["summary", "full", "redacted"] }, redactFields: { type: "array", items: { type: "string" } } } },
    effect: { enum: ["read", "propose", "draft", "event", "write", "destructive"] },
    directBusinessWrite: { type: "boolean" }
  }
} satisfies JsonSchema;
