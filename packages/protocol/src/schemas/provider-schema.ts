import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const providerBundleSchemaDescriptor = createSdkSchemaDescriptor("ProviderBundle", "waggle.sdk.ProviderBundle");
export const providerBundleRegistryRecordSchemaDescriptor = createSdkSchemaDescriptor("ProviderBundleRegistryRecord", "waggle.sdk.ProviderBundleRegistryRecord");
export const providerBundlesResponseSchemaDescriptor = createSdkSchemaDescriptor("ProviderBundlesResponse", "waggle.sdk.ProviderBundlesResponse");
export const providerInstallationSchemaDescriptor = createSdkSchemaDescriptor("ProviderInstallation", "waggle.sdk.ProviderInstallation");
export const createProviderInstallationRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProviderInstallationRequest", "waggle.sdk.CreateProviderInstallationRequest");
export const providerInstallationsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProviderInstallationsResponse", "waggle.sdk.ProviderInstallationsResponse");
export const providerBindingSchemaDescriptor = createSdkSchemaDescriptor("ProviderBinding", "waggle.sdk.ProviderBinding");
export const createProviderBindingRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProviderBindingRequest", "waggle.sdk.CreateProviderBindingRequest");
export const patchProviderBindingRequestSchemaDescriptor = createSdkSchemaDescriptor("PatchProviderBindingRequest", "waggle.sdk.PatchProviderBindingRequest");
export const projectProviderBindingsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProjectProviderBindingsResponse", "waggle.sdk.ProjectProviderBindingsResponse");
export const contextDefinitionSchemaDescriptor = createSdkSchemaDescriptor("ContextDefinition", "waggle.sdk.ContextDefinition");
export const providerToolsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProviderToolsResponse", "waggle.sdk.ProviderToolsResponse");
export const providerContextsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProviderContextsResponse", "waggle.sdk.ProviderContextsResponse");
export const contextDefinitionsValidationRequestSchemaDescriptor = createSdkSchemaDescriptor("ContextDefinitionsValidationRequest", "waggle.sdk.ContextDefinitionsValidationRequest");
export const contextDefinitionsValidationResponseSchemaDescriptor = createSdkSchemaDescriptor("ContextDefinitionsValidationResponse", "waggle.sdk.ContextDefinitionsValidationResponse");
export const callbackEventEnvelopeSchemaDescriptor = createSdkSchemaDescriptor("CallbackEventEnvelope", "waggle.sdk.CallbackEventEnvelope");
export const confirmationBridgeDefinitionSchemaDescriptor = createSdkSchemaDescriptor("ConfirmationBridgeDefinition", "waggle.sdk.ConfirmationBridgeDefinition");

export const providerBundleJsonSchema = {
  $id: providerBundleSchemaDescriptor.id,
  type: "object",
  required: ["schemaVersion", "providerId", "version", "displayName", "auth", "capabilities"],
  properties: {
    schemaVersion: { type: "string" },
    providerId: { type: "string" },
    version: { type: "string" },
    displayName: { type: "string" },
    owner: { type: "string" },
    metadata: { type: "object" },
    auth: {
      type: "object",
      required: ["mode", "credentialScope"],
      properties: {
        mode: { enum: ["hmac", "mTLS", "service_token", "none"] },
        audience: { type: "string" },
        credentialScope: { enum: ["provider_transport_only", "product_backend_only"] }
      }
    },
    capabilities: {
      type: "object",
      properties: {
        toolProviders: { type: "array", items: { type: "string" } },
        contextProviders: { type: "array", items: { type: "string" } },
        callbackProviders: { type: "array", items: { type: "string" } },
        confirmationBridges: { type: "array", items: { type: "string" } }
      }
    },
    compatibility: { type: "object" },
    endpoints: { type: "object" },
    riskDefaults: { type: "object" }
  }
} satisfies JsonSchema;

export const providerBundleRegistryRecordJsonSchema = {
  $id: providerBundleRegistryRecordSchemaDescriptor.id,
  type: "object",
  required: ["kind", "providerId", "bundle", "status", "registryVersion", "verification", "createdAt", "updatedAt"],
  properties: {
    kind: { const: "ProviderBundleRegistryRecord" },
    providerId: { type: "string" },
    bundle: { $ref: providerBundleSchemaDescriptor.id },
    status: { enum: ["draft", "registered", "verified", "disabled", "deprecated"] },
    registryVersion: { type: "number" },
    verification: { type: "object" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  }
} satisfies JsonSchema;

export const providerBundlesResponseJsonSchema = {
  $id: providerBundlesResponseSchemaDescriptor.id,
  type: "object",
  required: ["providerBundles"],
  properties: {
    providerBundles: { type: "array", items: { $ref: providerBundleRegistryRecordSchemaDescriptor.id } }
  }
} satisfies JsonSchema;

export const providerInstallationJsonSchema = {
  $id: providerInstallationSchemaDescriptor.id,
  type: "object",
  required: ["id", "providerId", "providerVersion", "externalSystemId", "status", "authRef", "endpoints", "health", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string" },
    providerId: { type: "string" },
    providerVersion: { type: "string" },
    externalSystemId: { type: "string" },
    tenantRef: { type: "string" },
    status: { enum: ["pending", "active", "suspended", "deprecated"] },
    authRef: { type: "string" },
    endpoints: { type: "object" },
    health: { type: "object" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  }
} satisfies JsonSchema;

export const createProviderInstallationRequestJsonSchema = {
  $id: createProviderInstallationRequestSchemaDescriptor.id,
  type: "object",
  required: ["providerId", "providerVersion", "externalSystemId", "authRef", "endpoints"],
  properties: {
    id: { type: "string" },
    providerId: { type: "string" },
    providerVersion: { type: "string" },
    externalSystemId: { type: "string" },
    tenantRef: { type: "string" },
    authRef: { type: "string" },
    endpoints: { type: "object" }
  }
} satisfies JsonSchema;

export const providerInstallationsResponseJsonSchema = {
  $id: providerInstallationsResponseSchemaDescriptor.id,
  type: "object",
  required: ["providerInstallations"],
  properties: {
    providerInstallations: { type: "array", items: { $ref: providerInstallationSchemaDescriptor.id } }
  }
} satisfies JsonSchema;

export const providerBindingJsonSchema = {
  $id: providerBindingSchemaDescriptor.id,
  type: "object",
  required: ["id", "projectId", "providerInstallationId", "enabledCapabilities", "status"],
  properties: {
    id: { type: "string" },
    projectId: { type: "string" },
    providerInstallationId: { type: "string" },
    agentPackageIds: { type: "array", items: { type: "string" } },
    enabledCapabilities: { type: "array", items: { type: "string" } },
    policyOverrides: { type: "object" },
    status: { enum: ["active", "disabled"] }
  }
} satisfies JsonSchema;

export const createProviderBindingRequestJsonSchema = {
  $id: createProviderBindingRequestSchemaDescriptor.id,
  type: "object",
  required: ["providerInstallationId", "enabledCapabilities"],
  properties: {
    providerInstallationId: { type: "string" },
    agentPackageIds: { type: "array", items: { type: "string" } },
    enabledCapabilities: { type: "array", items: { type: "string" } },
    policyOverrides: { type: "object" }
  }
} satisfies JsonSchema;

export const patchProviderBindingRequestJsonSchema = {
  $id: patchProviderBindingRequestSchemaDescriptor.id,
  type: "object",
  properties: {
    agentPackageIds: { type: "array", items: { type: "string" } },
    enabledCapabilities: { type: "array", items: { type: "string" } },
    policyOverrides: { type: "object" },
    status: { enum: ["active", "disabled"] }
  }
} satisfies JsonSchema;

export const projectProviderBindingsResponseJsonSchema = {
  $id: projectProviderBindingsResponseSchemaDescriptor.id,
  type: "object",
  required: ["projectId", "providerBindings"],
  properties: {
    projectId: { type: "string" },
    providerBindings: { type: "array", items: { $ref: providerBindingSchemaDescriptor.id } }
  }
} satisfies JsonSchema;

export const contextDefinitionJsonSchema = {
  $id: contextDefinitionSchemaDescriptor.id,
  type: "object",
  required: ["key", "providerRef", "description", "type", "outputSchemaRef", "freshness", "redactionPolicyRef", "evidencePolicy"],
  properties: {
    key: { type: "string" },
    providerRef: { type: "string" },
    description: { type: "string" },
    type: { enum: ["snapshot", "summary", "refs", "controlled_search", "range"] },
    inputSchemaRef: { type: "string" },
    outputSchemaRef: { type: "string" },
    maxBytes: { type: "number" },
    maxItems: { type: "number" },
    freshness: { enum: ["run_start", "on_demand", "session_start", "cached"] },
    redactionPolicyRef: { type: "string" },
    evidencePolicy: { enum: ["store_snapshot", "store_ref_hash", "store_summary_only", "none"] },
    productVisibilityRules: { type: "array", items: { type: "string" } },
    allowedAgentPackages: { type: "array", items: { type: "string" } }
  }
} satisfies JsonSchema;

export const providerToolsResponseJsonSchema = {
  $id: providerToolsResponseSchemaDescriptor.id,
  type: "object",
  required: ["providerId", "tools"],
  properties: {
    providerId: { type: "string" },
    tools: { type: "array", items: { type: "object" } }
  }
} satisfies JsonSchema;

export const providerContextsResponseJsonSchema = {
  $id: providerContextsResponseSchemaDescriptor.id,
  type: "object",
  required: ["providerId", "contexts"],
  properties: {
    providerId: { type: "string" },
    contexts: { type: "array", items: { $ref: contextDefinitionSchemaDescriptor.id } }
  }
} satisfies JsonSchema;

export const contextDefinitionsValidationRequestJsonSchema = {
  $id: contextDefinitionsValidationRequestSchemaDescriptor.id,
  type: "object",
  required: ["contexts"],
  properties: {
    contexts: { type: "array", items: { $ref: contextDefinitionSchemaDescriptor.id } }
  }
} satisfies JsonSchema;

export const contextDefinitionsValidationResponseJsonSchema = {
  $id: contextDefinitionsValidationResponseSchemaDescriptor.id,
  type: "object",
  required: ["ok", "errors"],
  properties: {
    ok: { type: "boolean" },
    errors: { type: "array", items: { type: "string" } }
  }
} satisfies JsonSchema;

export const callbackEventEnvelopeJsonSchema = {
  $id: callbackEventEnvelopeSchemaDescriptor.id,
  type: "object",
  required: ["eventId", "eventType", "providerId", "projectId", "runId", "sequence", "idempotencyKey", "occurredAt", "payload", "signature", "redactionLevel"],
  properties: {
    eventId: { type: "string" },
    eventType: { enum: ["run.lifecycle", "message.delta", "message.completed", "tool.call.public_view", "business_effect.proposed", "confirmation.required", "confirmation.resolved", "artifact.created", "evidence.ready", "run.terminal"] },
    providerId: { type: "string" },
    projectId: { type: "string" },
    runId: { type: "string" },
    sessionId: { type: "string" },
    sequence: { type: "number" },
    idempotencyKey: { type: "string" },
    occurredAt: { type: "string" },
    payload: {},
    signature: { type: "string" },
    redactionLevel: { enum: ["none", "partial", "full"] }
  }
} satisfies JsonSchema;

export const confirmationBridgeDefinitionJsonSchema = {
  $id: confirmationBridgeDefinitionSchemaDescriptor.id,
  type: "object",
  required: ["providerId", "owner", "mode", "supportedProposalTypes", "supportedDecisions", "callbackEventTypes", "productUiContract"],
  properties: {
    providerId: { type: "string" },
    owner: { const: "product" },
    mode: { enum: ["callback_then_decide", "product_polling"] },
    supportedProposalTypes: { type: "array", items: { type: "string" } },
    supportedDecisions: { type: "array", items: { enum: ["approve", "reject", "revise_via_chat", "expire"] } },
    decisionEndpoint: { type: "string" },
    callbackEventTypes: { type: "array", items: { enum: ["business_effect.proposed", "confirmation.required"] } },
    productUiContract: {
      type: "object",
      required: ["cardKinds", "exposeToolNameToUser", "requireBusinessSummary", "allowStructuredRevision"],
      properties: {
        cardKinds: { type: "array", items: { type: "string" } },
        exposeToolNameToUser: { const: false },
        requireBusinessSummary: { const: true },
        allowStructuredRevision: { type: "boolean" }
      }
    }
  }
} satisfies JsonSchema;
