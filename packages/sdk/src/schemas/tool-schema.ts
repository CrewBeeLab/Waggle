import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const toolDefinitionSchemaDescriptor = createSdkSchemaDescriptor("ToolDefinition", "beeloop.sdk.ToolDefinition.v0.5");

export const toolDefinitionJsonSchema = {
  $id: toolDefinitionSchemaDescriptor.id,
  type: "object",
  required: ["name", "version", "description", "inputSchema", "outputSchema", "requiredScope", "riskLevel", "confirmationRequired", "resourceScopes", "implementationEndpoint", "auditPolicy", "timeoutMs", "retryPolicy", "effect", "directBusinessWrite"],
  properties: {
    name: { type: "string" },
    version: { type: "string" },
    description: { type: "string" },
    namespace: { type: "string" },
    inputSchema: { type: "object" },
    outputSchema: { type: "object" },
    implementationType: { enum: ["product_api", "beeloop_builtin", "external_adapter", "native_harness"] },
    endpoint: { type: "string" },
    requiredScope: { type: "string" },
    riskLevel: { enum: ["low", "medium", "high", "critical", "system"] },
    confirmationRequired: { type: "boolean" },
    resourceScopes: { type: "array" },
    implementationEndpoint: { type: "string" },
    auditPolicy: { type: "string" },
    timeoutMs: { type: "number" },
    retryPolicy: { type: "object", required: ["maxAttempts"], properties: { maxAttempts: { type: "integer" } } },
    idempotency: { type: "object", required: ["required", "keyFields"], properties: { required: { type: "boolean" }, keyFields: { type: "array", items: { type: "string" } } } },
    rateLimit: { type: "object", required: ["perRun", "perMinute"], properties: { perRun: { type: "integer" }, perMinute: { type: "integer" } } },
    audit: { type: "object", required: ["level", "redactFields"], properties: { level: { enum: ["summary", "full", "redacted"] }, redactFields: { type: "array", items: { type: "string" } } } },
    effect: { enum: ["read", "propose", "draft", "event", "write", "destructive", "system"] },
    directBusinessWrite: { type: "boolean" },
    idempotencyRequired: { type: "boolean" },
    sandboxRequirement: { enum: ["none", "tool", "run", "session", "workspace", "environment"] }
  }
} satisfies JsonSchema;
