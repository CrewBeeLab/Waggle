import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const toolDefinitionSchemaDescriptor = createSdkSchemaDescriptor("ToolDefinition", "waggle.sdk.ToolDefinition");

export const toolDefinitionJsonSchema = {
  $id: toolDefinitionSchemaDescriptor.id,
  type: "object",
  required: ["name", "description", "inputSchema", "outputSchema", "requiredScope", "riskLevel", "confirmationRequired", "resourceScopes", "implementationEndpoint", "auditPolicy", "timeoutMs", "retryPolicy", "effect", "directBusinessWrite", "toolProxyRequired"],
  properties: {
    name: { type: "string" },
    description: { type: "string" },
    namespace: { type: "string" },
    inputSchema: { type: "object" },
    outputSchema: { type: "object" },
    implementationType: { enum: ["product_api", "waggle_builtin", "external_adapter", "native_harness"] },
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
    sandboxRequirement: { enum: ["none", "tool", "run", "session", "workspace", "environment"] },
    toolProxyRequired: { const: true },
    productCredentialPolicy: { enum: ["tool_proxy_injected", "none"] }
  }
} satisfies JsonSchema;
