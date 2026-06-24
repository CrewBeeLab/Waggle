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
    providerRef: { type: "string" },
    implementationType: { enum: ["product_provider", "product_api", "waggle_builtin", "external_adapter", "native_harness"] },
    endpoint: { type: "string" },
    requiredScope: { type: "string" },
    riskLevel: { enum: ["low", "medium", "high", "critical", "system"] },
    confirmationRequired: { type: "boolean" },
    defaultDecision: { enum: ["allow", "deny", "ask", "product_confirmation_required"] },
    confirmationOwner: { enum: ["waggle", "product", "none"] },
    resourceScopes: { type: "array" },
    implementationEndpoint: { type: "string" },
    auditPolicy: { type: "string" },
    timeoutMs: { type: "number" },
    retryPolicy: { type: "object", required: ["maxAttempts"], properties: { maxAttempts: { type: "integer" } } },
    idempotency: { type: "object", required: ["required", "keyFields"], properties: { required: { type: "boolean" }, keyFields: { type: "array", items: { type: "string" } } } },
    rateLimit: { type: "object", required: ["perRun", "perMinute"], properties: { perRun: { type: "integer" }, perMinute: { type: "integer" } } },
    audit: { type: "object", required: ["level", "redactFields"], properties: { level: { enum: ["summary", "full", "redacted"] }, redactFields: { type: "array", items: { type: "string" } } } },
    effect: { enum: ["read", "propose", "draft", "event", "write", "destructive", "execute", "external", "system"] },
    directBusinessWrite: { type: "boolean" },
    idempotencyRequired: { type: "boolean" },
    sandboxRequirement: { enum: ["none", "tool", "run", "session", "workspace", "environment"] },
    toolProxyRequired: { const: true },
    productCredentialPolicy: { enum: ["tool_proxy_injected", "none"] },
    outputContract: { enum: ["ToolResult", "BusinessEffectProposal", "ArtifactRef", "ContextRef"] },
    agentCallable: { type: "boolean" },
    requiresConfirmedProposal: { type: "boolean" },
    requiresProductSignature: { type: "boolean" },
    directMode: {
      type: "object",
      properties: {
        defaultDecision: { enum: ["allow", "deny", "ask"] },
        userVisibleLabel: { type: "string" }
      }
    },
    productMode: {
      type: "object",
      properties: {
        exposeToolNameToUser: { const: false },
        proposalRequired: { type: "boolean" },
        commitRequiresProductConfirmation: { type: "boolean" }
      }
    },
    ui: {
      type: "object",
      properties: {
        displayName: { type: "string" },
        gerund: { type: "string" },
        defaultDisplay: { enum: ["tiny", "compact", "expanded"] },
        summaryTemplate: { type: "string" },
        targetFields: { type: "array", items: { type: "string" } },
        inspectorKind: { enum: ["file", "diff", "terminal", "artifact", "json", "none"] }
      }
    }
  }
} satisfies JsonSchema;
