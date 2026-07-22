import type { JsonSchema } from "../json.js";
import { createSdkSchemaDescriptor } from "./schema-descriptor.js";

export const providerBundleSchemaDescriptor = createSdkSchemaDescriptor("ProviderBundle", "waggle.sdk.ProviderBundle");
export const providerBundleRegistryRecordSchemaDescriptor = createSdkSchemaDescriptor("ProviderBundleRegistryRecord", "waggle.sdk.ProviderBundleRegistryRecord");
export const providerBundlesResponseSchemaDescriptor = createSdkSchemaDescriptor("ProviderBundlesResponse", "waggle.sdk.ProviderBundlesResponse");
export const providerInstallationSchemaDescriptor = createSdkSchemaDescriptor("ProviderInstallation", "waggle.sdk.ProviderInstallation");
export const createProviderInstallationRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProviderInstallationRequest", "waggle.sdk.CreateProviderInstallationRequest");
export const providerInstallationsResponseSchemaDescriptor = createSdkSchemaDescriptor("ProviderInstallationsResponse", "waggle.sdk.ProviderInstallationsResponse");
export const providerAvailabilitySchemaDescriptor = createSdkSchemaDescriptor("ProviderAvailability", "waggle.sdk.ProviderAvailability");
export const createProviderAvailabilityRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateProviderAvailabilityRequest", "waggle.sdk.CreateProviderAvailabilityRequest");
export const patchProviderAvailabilityRequestSchemaDescriptor = createSdkSchemaDescriptor("PatchProviderAvailabilityRequest", "waggle.sdk.PatchProviderAvailabilityRequest");
export const providerAvailabilityResponseSchemaDescriptor = createSdkSchemaDescriptor("ProviderAvailabilityResponse", "waggle.sdk.ProviderAvailabilityResponse");
export const agentPackageProviderRequirementSchemaDescriptor = createSdkSchemaDescriptor("AgentPackageProviderRequirement", "waggle.sdk.AgentPackageProviderRequirement");
export const sessionProviderProfileSchemaDescriptor = createSdkSchemaDescriptor("SessionProviderProfile", "waggle.sdk.SessionProviderProfile");
export const createSessionProviderProfileRequestSchemaDescriptor = createSdkSchemaDescriptor("CreateSessionProviderProfileRequest", "waggle.sdk.CreateSessionProviderProfileRequest");
export const runProviderRequestSchemaDescriptor = createSdkSchemaDescriptor("RunProviderRequest", "waggle.sdk.RunProviderRequest");
export const runProviderSurfaceSchemaDescriptor = createSdkSchemaDescriptor("RunProviderSurface", "waggle.sdk.RunProviderSurface");
export const runProviderSurfaceResponseSchemaDescriptor = createSdkSchemaDescriptor("RunProviderSurfaceResponse", "waggle.sdk.RunProviderSurfaceResponse");
export const runProviderSurfaceExplainResponseSchemaDescriptor = createSdkSchemaDescriptor("RunProviderSurfaceExplainResponse", "waggle.sdk.RunProviderSurfaceExplainResponse");
export const providerRequestEnvelopeSchemaDescriptor = createSdkSchemaDescriptor("ProviderRequestEnvelope", "waggle.sdk.ProviderRequestEnvelope");
export const providerResponseEnvelopeSchemaDescriptor = createSdkSchemaDescriptor("ProviderResponseEnvelope", "waggle.sdk.ProviderResponseEnvelope");
export const providerCapabilityResolvePayloadSchemaDescriptor = createSdkSchemaDescriptor("ProviderCapabilityResolvePayload", "waggle.sdk.ProviderCapabilityResolvePayload");
export const providerCapabilityResolveOutputSchemaDescriptor = createSdkSchemaDescriptor("ProviderCapabilityResolveOutput", "waggle.sdk.ProviderCapabilityResolveOutput");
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
  required: ["schemaVersion", "providerId", "version", "displayName", "transport", "capabilities", "compatibility"],
  properties: {
    schemaVersion: { type: "string" },
    providerId: { type: "string" },
    version: { type: "string" },
    displayName: { type: "string" },
    metadata: { type: "object" },
    transport: {
      type: "object",
      required: ["protocol", "auth"],
      properties: {
        protocol: { const: "http" },
        baseUrl: { type: "string" },
        healthPath: { type: "string" },
        capabilitiesResolvePath: { type: "string" },
        toolsInvokePath: { type: "string" },
        contextsFetchPath: { type: "string" },
        callbacksDeliverPath: { type: "string" },
        confirmationsDescribePath: { type: "string" },
        auth: {
          type: "object",
          required: ["mode", "credentialScope"],
          properties: {
            mode: { enum: ["hmac", "mTLS", "service_token", "none"] },
            audience: { type: "string" },
            credentialScope: { enum: ["provider_transport_only", "product_backend_only"] }
          }
        }
      }
    },
    capabilities: {
      type: "object",
      properties: {
        tools: { type: "array", items: { type: "object" } },
        contexts: { type: "array", items: { type: "object" } },
        callbacks: { type: "array", items: { type: "object" } },
        confirmations: { type: "array", items: { type: "object" } }
      }
    },
    compatibility: { type: "object", required: ["waggleProtocol", "providerSchema"], properties: { waggleProtocol: { type: "string" }, providerSchema: { type: "string" } } },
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
  required: ["id", "providerId", "providerVersion", "externalSystemId", "status", "authRef", "transport", "health", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string" },
    providerId: { type: "string" },
    providerVersion: { type: "string" },
    externalSystemId: { type: "string" },
    tenantRef: { type: "string" },
    status: { enum: ["pending", "active", "suspended", "deprecated"] },
    authRef: { type: "string" },
    transport: { type: "object" },
    health: { type: "object" },
    contractTestResult: { type: "object" },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  }
} satisfies JsonSchema;

export const createProviderInstallationRequestJsonSchema = {
  $id: createProviderInstallationRequestSchemaDescriptor.id,
  type: "object",
  required: ["providerId", "providerVersion", "externalSystemId", "authRef", "transport"],
  properties: {
    id: { type: "string" },
    providerId: { type: "string" },
    providerVersion: { type: "string" },
    externalSystemId: { type: "string" },
    tenantRef: { type: "string" },
    authRef: { type: "string" },
    transport: { type: "object" }
  }
} satisfies JsonSchema;

export const providerAvailabilityJsonSchema = {
  $id: providerAvailabilitySchemaDescriptor.id,
  type: "object",
  required: ["id", "providerInstallationId", "scope", "status", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string" },
    providerInstallationId: { type: "string" },
    scope: { type: "object", required: ["type"], properties: { type: { enum: ["external_system", "tenant", "project", "actor"] }, externalSystemId: { type: "string" }, tenantRef: { type: "string" }, projectId: { type: "string" }, actorRef: { type: "string" } } },
    allowedProviderFamilies: { type: "array", items: { type: "string" } },
    allowedCapabilities: { type: "array", items: { type: "string" } },
    policyHints: { type: "object" },
    status: { enum: ["active", "disabled"] },
    createdAt: { type: "string" },
    updatedAt: { type: "string" }
  }
} satisfies JsonSchema;

export const createProviderAvailabilityRequestJsonSchema = {
  $id: createProviderAvailabilityRequestSchemaDescriptor.id,
  type: "object",
  required: ["providerInstallationId", "scope"],
  properties: {
    providerInstallationId: { type: "string" },
    scope: { type: "object" },
    allowedProviderFamilies: { type: "array", items: { type: "string" } },
    allowedCapabilities: { type: "array", items: { type: "string" } },
    policyHints: { type: "object" },
    status: { enum: ["active", "disabled"] }
  }
} satisfies JsonSchema;

export const patchProviderAvailabilityRequestJsonSchema = {
  $id: patchProviderAvailabilityRequestSchemaDescriptor.id,
  type: "object",
  properties: {
    allowedProviderFamilies: { type: "array", items: { type: "string" } },
    allowedCapabilities: { type: "array", items: { type: "string" } },
    policyHints: { type: "object" },
    status: { enum: ["active", "disabled"] }
  }
} satisfies JsonSchema;

export const providerAvailabilityResponseJsonSchema = {
  $id: providerAvailabilityResponseSchemaDescriptor.id,
  type: "object",
  required: ["providerAvailability"],
  properties: { providerAvailability: { type: "array", items: { $ref: providerAvailabilitySchemaDescriptor.id } } }
} satisfies JsonSchema;

export const agentPackageProviderRequirementJsonSchema = {
  $id: agentPackageProviderRequirementSchemaDescriptor.id,
  type: "object",
  required: ["agentPackageId", "version"],
  properties: {
    agentPackageId: { type: "string" },
    version: { type: "string" },
    requiredTools: { type: "array", items: { type: "string" } },
    optionalTools: { type: "array", items: { type: "string" } },
    requiredContexts: { type: "array", items: { type: "string" } },
    optionalContexts: { type: "array", items: { type: "string" } },
    requiredCallbacks: { type: "array", items: { type: "string" } },
    optionalCallbacks: { type: "array", items: { type: "string" } },
    requiredConfirmationBridges: { type: "array", items: { type: "string" } },
    optionalConfirmationBridges: { type: "array", items: { type: "string" } },
    businessEffects: { type: "object" }
  }
} satisfies JsonSchema;

export const sessionProviderProfileJsonSchema = {
  $id: sessionProviderProfileSchemaDescriptor.id,
  type: "object",
  required: ["id", "projectId", "sessionId", "agentPackageId", "profileName", "createdAt", "updatedAt"],
  properties: { id: { type: "string" }, projectId: { type: "string" }, sessionId: { type: "string" }, agentPackageId: { type: "string" }, profileName: { type: "string" }, enabledOptionalTools: { type: "array", items: { type: "string" } }, enabledOptionalContexts: { type: "array", items: { type: "string" } }, enabledOptionalCallbacks: { type: "array", items: { type: "string" } }, selectedConfirmationBridge: { type: "string" }, policyOverrides: { type: "object" }, createdAt: { type: "string" }, updatedAt: { type: "string" } }
} satisfies JsonSchema;

export const createSessionProviderProfileRequestJsonSchema = {
  $id: createSessionProviderProfileRequestSchemaDescriptor.id,
  type: "object",
  required: ["profileName"],
  properties: { profileName: { type: "string" }, enabledOptionalTools: { type: "array", items: { type: "string" } }, enabledOptionalContexts: { type: "array", items: { type: "string" } }, enabledOptionalCallbacks: { type: "array", items: { type: "string" } }, selectedConfirmationBridge: { type: "string" }, policyOverrides: { type: "object" } }
} satisfies JsonSchema;

export const runProviderRequestJsonSchema = {
  $id: runProviderRequestSchemaDescriptor.id,
  type: "object",
  properties: { requestedTools: { type: "array", items: { type: "string" } }, requestedContexts: { type: "array", items: { type: "string" } }, requestedCallbacks: { type: "array", items: { type: "string" } }, requestedConfirmationBridge: { type: "string" }, contextHints: { type: "object" }, businessEffectHints: { type: "object" }, reason: { type: "string" } }
} satisfies JsonSchema;

export const runProviderSurfaceJsonSchema = {
  $id: runProviderSurfaceSchemaDescriptor.id,
  type: "object",
  required: ["id", "runId", "projectId", "sessionId", "agentPackageId", "actorRef", "providerInstallations", "tools", "contexts", "callbacks", "confirmations", "policyHash", "providerSchemaHash", "resolvedAt", "expiresAt", "explain"],
  properties: { id: { type: "string" }, runId: { type: "string" }, projectId: { type: "string" }, sessionId: { type: "string" }, agentPackageId: { type: "string" }, actorRef: { type: "string" }, providerInstallations: { type: "array", items: { type: "object" } }, tools: { type: "array", items: { type: "object" } }, contexts: { type: "array", items: { type: "object" } }, callbacks: { type: "array", items: { type: "object" } }, confirmations: { type: "array", items: { type: "object" } }, policyHash: { type: "string" }, providerSchemaHash: { type: "string" }, resolvedAt: { type: "string" }, expiresAt: { type: "string" }, explain: { type: "array", items: { type: "object" } } }
} satisfies JsonSchema;

export const runProviderSurfaceResponseJsonSchema = { $id: runProviderSurfaceResponseSchemaDescriptor.id, type: "object", required: ["runProviderSurface"], properties: { runProviderSurface: { $ref: runProviderSurfaceSchemaDescriptor.id } } } satisfies JsonSchema;
export const runProviderSurfaceExplainResponseJsonSchema = { $id: runProviderSurfaceExplainResponseSchemaDescriptor.id, type: "object", required: ["runId", "explain"], properties: { runId: { type: "string" }, explain: { type: "array", items: { type: "object" } } } } satisfies JsonSchema;
export const providerRequestEnvelopeJsonSchema = { $id: providerRequestEnvelopeSchemaDescriptor.id, type: "object", required: ["requestId", "providerId", "providerInstallationId", "sentAt", "protocolVersion", "payload", "signature"], properties: { requestId: { type: "string" }, providerId: { type: "string" }, providerInstallationId: { type: "string" }, runRef: { type: "object" }, idempotencyKey: { type: "string" }, sentAt: { type: "string" }, protocolVersion: { type: "string" }, schemaHash: { type: "string" }, payload: {}, signature: { type: "object" } } } satisfies JsonSchema;
export const providerResponseEnvelopeJsonSchema = { $id: providerResponseEnvelopeSchemaDescriptor.id, type: "object", required: ["requestId", "status", "producedAt"], properties: { requestId: { type: "string" }, status: { enum: ["ok", "denied", "degraded", "error"] }, output: {}, error: { type: "object" }, auditRef: { type: "string" }, redactionSummary: { type: "object" }, producedAt: { type: "string" }, signature: { type: "object" } } } satisfies JsonSchema;
export const providerCapabilityResolvePayloadJsonSchema = { $id: providerCapabilityResolvePayloadSchemaDescriptor.id, type: "object", required: ["project", "run", "packageRequirements", "boundaryDraft"], properties: { project: { type: "object" }, session: { type: "object" }, run: { type: "object" }, packageRequirements: { $ref: agentPackageProviderRequirementSchemaDescriptor.id }, boundaryDraft: { type: "object" } } } satisfies JsonSchema;
export const providerCapabilityResolveOutputJsonSchema = { $id: providerCapabilityResolveOutputSchemaDescriptor.id, type: "object", properties: { enabledTools: { type: "array", items: { type: "string" } }, enabledContexts: { type: "array", items: { type: "string" } }, enabledCallbacks: { type: "array", items: { type: "string" } }, enabledConfirmationBridges: { type: "array", items: { type: "string" } }, policyHints: { type: "object" }, productVisibility: { type: "object" }, expiresAt: { type: "string" } } } satisfies JsonSchema;

export const providerInstallationsResponseJsonSchema = {
  $id: providerInstallationsResponseSchemaDescriptor.id,
  type: "object",
  required: ["providerInstallations"],
  properties: {
    providerInstallations: { type: "array", items: { $ref: providerInstallationSchemaDescriptor.id } }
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
    eventType: { enum: ["run.lifecycle", "run.progress", "message.delta", "message.completed", "tool.call.public_view", "business_effect.proposed", "confirmation.required", "confirmation.resolved", "artifact.created", "evidence.ready", "run.terminal"] },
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
