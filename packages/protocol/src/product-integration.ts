import type { ToolDefinition } from "./tool.js";

export type RetryPolicy = { readonly maxAttempts: number; readonly backoffMs?: number; readonly maxRetries?: number; readonly retryableStatus?: readonly number[] };

export type RedactionPolicy = string;

export type BusinessEffectType = "read" | "draft" | "propose" | "write" | "destructive" | "event" | "system" | "business_effect_commit" | string;

export type ProviderAuthMode = "hmac" | "mTLS" | "service_token" | "none";

export type ConfirmationOwner = "waggle" | "product" | "none";

export type ProductModePermissionDecision = "allow" | "deny" | "product_confirmation_required";

export type ProviderInstallationStatus = "pending" | "active" | "suspended" | "deprecated";

export type ProviderBindingStatus = "active" | "disabled";

export type ContextDefinitionType = "snapshot" | "summary" | "refs" | "controlled_search" | "range";

export type ContextFreshness = "run_start" | "on_demand" | "session_start" | "cached";

export type ContextEvidencePolicy = "store_snapshot" | "store_ref_hash" | "store_summary_only" | "none";

export type CallbackEventType =
  | "run.lifecycle"
  | "message.delta"
  | "message.completed"
  | "tool.call.public_view"
  | "business_effect.proposed"
  | "confirmation.required"
  | "confirmation.resolved"
  | "artifact.created"
  | "evidence.ready"
  | "run.terminal";

export type ProductToolProviderProtocol = "http" | "grpc" | "mcp_adapter" | "internal";

export type ProductCallbackProtocol = "webhook" | "sse" | "polling" | "none";

export type ProductIntegrationAuth = "hmac" | "mTLS" | "service_token" | "none";

export type ProductIntegrationStatus = "draft" | "registered" | "verified" | "disabled" | "deprecated";

export type ProductIntegrationVerificationStatus = "not_verified" | "verified" | "failed";

export interface ProductIntegrationVerificationCheck {
  readonly name: "manifest" | "tool_provider" | "callback" | "data_boundary";
  readonly status: "passed" | "failed";
  readonly message: string;
}

export interface ProductIntegrationVerificationRecord {
  readonly status: ProductIntegrationVerificationStatus;
  readonly checkedAt?: string;
  readonly checks: readonly ProductIntegrationVerificationCheck[];
  readonly errors: readonly string[];
}

export interface ProductIntegrationVersionRecord {
  readonly revision: number;
  readonly manifestVersion?: string;
  readonly status: ProductIntegrationStatus;
  readonly changedAt: string;
  readonly changedBy: string;
  readonly reason: "registered" | "updated" | "verified" | "verification_failed" | "disabled";
}

export interface ProductIntegrationCompatibilityManifest {
  readonly productId: string;
  readonly displayName: string;
  readonly version?: string;
  readonly toolProvider: {
    readonly protocol?: ProductToolProviderProtocol;
    readonly baseUrl?: string;
    readonly auth: ProductIntegrationAuth;
    readonly allowedToolNamespaces: readonly string[];
    readonly timeoutMs: number;
    readonly retryPolicy: RetryPolicy;
    readonly redactionPolicy?: RedactionPolicy;
  };
  readonly callback: {
    readonly protocol: ProductCallbackProtocol;
    readonly url?: string;
    readonly auth: "hmac" | "mTLS" | "none";
    readonly eventTypes?: readonly string[];
  };
  readonly contextProvider: {
    readonly endpoint?: string;
    readonly acceptedContextKeys: readonly string[];
    readonly maxContextBytes: number;
    readonly redactionPolicy: RedactionPolicy;
  };
  readonly confirmationBridge: {
    readonly type: "product_owned" | "waggle_dev_only" | "none";
    readonly requiredForEffects: readonly BusinessEffectType[];
    readonly resumeRunAfterConfirmation?: boolean;
  };
  readonly dataBoundary: {
    readonly businessDatabaseOwner?: "product_backend";
    readonly finalBusinessWriteOwner?: "product_backend";
    readonly productCredentialVisibility?: "tool_proxy_only" | "product_backend_only";
    readonly waggleMayStoreBusinessObjects: false;
    readonly waggleMayStoreSummaries: boolean;
    readonly waggleMayStoreTracePayloads: "none" | "redacted" | "summary";
    readonly piiPolicy?: "none" | "redact" | "hash" | "product_owned";
  };
}

export interface ProductIntegrationManifest {
  readonly productId: string;
  readonly displayName: string;
  readonly version?: string;
  readonly toolProvider: {
    readonly protocol?: ProductToolProviderProtocol;
    readonly baseUrl?: string;
    readonly auth: ProductIntegrationAuth;
    readonly allowedToolNamespaces: readonly string[];
    readonly timeoutMs: number;
    readonly retryPolicy: RetryPolicy;
    readonly redactionPolicy?: RedactionPolicy;
  };
  readonly callback: {
    readonly protocol: ProductCallbackProtocol;
    readonly url?: string;
    readonly auth: "hmac" | "mTLS" | "none";
    readonly eventTypes?: readonly string[];
  };
  readonly contextProvider: {
    readonly endpoint?: string;
    readonly acceptedContextKeys: readonly string[];
    readonly maxContextBytes: number;
    readonly redactionPolicy: RedactionPolicy;
  };
  readonly confirmationBridge: {
    readonly type: "product_owned";
    readonly requiredForEffects: readonly BusinessEffectType[];
    readonly resumeRunAfterConfirmation?: boolean;
  };
  readonly dataBoundary: {
    readonly businessDatabaseOwner: "product_backend";
    readonly finalBusinessWriteOwner: "product_backend";
    readonly productCredentialVisibility: "tool_proxy_only";
    readonly waggleMayStoreBusinessObjects: false;
    readonly waggleMayStoreSummaries: boolean;
    readonly waggleMayStoreTracePayloads: "none" | "redacted" | "summary";
    readonly piiPolicy?: "none" | "redact" | "hash" | "product_owned";
  };
  /** @deprecated ProductIntegration is a compatibility alias. New integrations should register ProviderBundle. */
  readonly providerBundle?: ProviderBundle;
}

export interface ProviderBundle {
  readonly schemaVersion: string;
  readonly providerId: string;
  readonly version: string;
  readonly displayName: string;
  readonly owner?: string;
  readonly metadata?: {
    readonly productFamily?: string;
    readonly description?: string;
    readonly docsUrl?: string;
    readonly supportContact?: string;
  };
  readonly auth: {
    readonly mode: ProviderAuthMode;
    readonly audience?: string;
    readonly credentialScope: "provider_transport_only" | "product_backend_only";
  };
  readonly capabilities: {
    readonly toolProviders?: readonly string[];
    readonly contextProviders?: readonly string[];
    readonly callbackProviders?: readonly string[];
    readonly confirmationBridges?: readonly string[];
  };
  readonly compatibility?: {
    readonly waggleProtocol?: string;
    readonly providerSchema?: string;
  };
  readonly endpoints?: {
    readonly toolProviderUrl?: string;
    readonly contextProviderUrl?: string;
    readonly callbackUrl?: string;
  };
  readonly riskDefaults?: Partial<Record<"read" | "propose" | "write" | "destructive" | "execute" | "external", "allow" | "deny" | "ask" | "product_confirmation_required">>;
}

export interface ProviderBundleRegistryRecord {
  readonly kind: "ProviderBundleRegistryRecord";
  readonly providerId: string;
  readonly bundle: ProviderBundle;
  readonly status: ProductIntegrationStatus;
  readonly registryVersion: number;
  readonly verification: ProductIntegrationVerificationRecord;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProviderBundlesResponse {
  readonly providerBundles: readonly ProviderBundleRegistryRecord[];
}

export interface ProviderInstallation {
  readonly id: string;
  readonly providerId: string;
  readonly providerVersion: string;
  readonly externalSystemId: string;
  readonly tenantRef?: string;
  readonly status: ProviderInstallationStatus;
  readonly authRef: string;
  readonly endpoints: Record<string, string>;
  readonly health: Record<string, unknown>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateProviderInstallationRequest {
  readonly id?: string;
  readonly providerId: string;
  readonly providerVersion: string;
  readonly externalSystemId: string;
  readonly tenantRef?: string;
  readonly authRef: string;
  readonly endpoints: Record<string, string>;
}

export interface ProviderInstallationsResponse {
  readonly providerInstallations: readonly ProviderInstallation[];
}

export interface ProviderBinding {
  readonly id: string;
  readonly projectId: string;
  readonly providerInstallationId: string;
  readonly agentPackageIds?: readonly string[];
  readonly enabledCapabilities: readonly string[];
  readonly policyOverrides?: Record<string, unknown>;
  readonly status: ProviderBindingStatus;
}

export interface CreateProviderBindingRequest {
  readonly providerInstallationId: string;
  readonly agentPackageIds?: readonly string[];
  readonly enabledCapabilities: readonly string[];
  readonly policyOverrides?: Record<string, unknown>;
}

export interface PatchProviderBindingRequest {
  readonly agentPackageIds?: readonly string[];
  readonly enabledCapabilities?: readonly string[];
  readonly policyOverrides?: Record<string, unknown>;
  readonly status?: ProviderBindingStatus;
}

export interface ProjectProviderBindingsResponse {
  readonly projectId: string;
  readonly providerBindings: readonly ProviderBinding[];
}

export interface ContextDefinition {
  readonly key: string;
  readonly providerRef: string;
  readonly description: string;
  readonly type: ContextDefinitionType;
  readonly inputSchemaRef?: string;
  readonly outputSchemaRef: string;
  readonly maxBytes?: number;
  readonly maxItems?: number;
  readonly freshness: ContextFreshness;
  readonly redactionPolicyRef: string;
  readonly evidencePolicy: ContextEvidencePolicy;
  readonly productVisibilityRules?: readonly string[];
  readonly allowedAgentPackages?: readonly string[];
}

export interface ProviderToolsResponse {
  readonly providerId: string;
  readonly tools: readonly ToolDefinition[];
}

export interface ProviderContextsResponse {
  readonly providerId: string;
  readonly contexts: readonly ContextDefinition[];
}

export interface ContextDefinitionsValidationRequest {
  readonly contexts: readonly ContextDefinition[];
}

export interface ContextDefinitionsValidationResponse {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export interface CallbackEventEnvelope<TPayload = unknown> {
  readonly eventId: string;
  readonly eventType: CallbackEventType;
  readonly providerId: string;
  readonly projectId: string;
  readonly runId: string;
  readonly sessionId?: string;
  readonly sequence: number;
  readonly idempotencyKey: string;
  readonly occurredAt: string;
  readonly payload: TPayload;
  readonly signature: string;
  readonly redactionLevel: "none" | "partial" | "full";
}

export interface ConfirmationBridgeDefinition {
  readonly providerId: string;
  readonly owner: "product";
  readonly mode: "callback_then_decide" | "product_polling";
  readonly supportedProposalTypes: readonly string[];
  readonly supportedDecisions: readonly ("approve" | "reject" | "revise_via_chat" | "expire")[];
  readonly decisionEndpoint?: string;
  readonly callbackEventTypes: readonly ("business_effect.proposed" | "confirmation.required")[];
  readonly productUiContract: {
    readonly cardKinds: readonly string[];
    readonly exposeToolNameToUser: false;
    readonly requireBusinessSummary: true;
    readonly allowStructuredRevision: boolean;
  };
}

export interface ProductIntegrationRegistryRecord {
  readonly kind: "ProductIntegrationRegistryRecord";
  readonly productId: string;
  readonly manifest: ProductIntegrationManifest;
  readonly status: ProductIntegrationStatus;
  readonly registryVersion: number;
  readonly verification: ProductIntegrationVerificationRecord;
  readonly versions: readonly ProductIntegrationVersionRecord[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly updatedBy: string;
  readonly disabledAt?: string;
  readonly disabledReason?: string;
}

export const productIntegrationContract = {
  contract: "ProductIntegration",
  deprecatedAliasFor: "ProviderBundle",
  ownsProductAccessContract: true,
  businessDatabaseOwner: "product_backend",
  productCredentialVisibility: "tool_proxy_only",
  requiredBoundaries: ["toolProvider", "callback", "contextProvider", "confirmationBridge", "dataBoundary"]
} as const;

export const productIntegrationInvariants = [
  "ProductIntegration is a deprecated compatibility alias for ProviderBundle / IntegrationProfile and is not an AgentPackage",
  "ProviderBundle plus ToolProvider, ContextProvider, CallbackProvider, and ConfirmationBridge define the product capability surface",
  "Product Backend owns final business writes and product business data",
  "Product credentials stay in Tool Proxy, Secret Store, ProductIntegration credential manager, or Product Backend",
  "RunnerWorker, model, and runtime adapter must not hold product service credentials"
] as const;

export const providerSurfaceInvariants = [
  "ProviderBundle is an installation and discovery contract, not a runtime parent of Project or Run",
  "ToolProvider exposes named, schema-governed tools only and must not expose arbitrary product API, SQL, or URL fetch proxies",
  "ContextProvider returns controlled snapshots, summaries, refs, or searches and never arbitrary database access",
  "CallbackProvider delivers signed, idempotent run and proposal events to the Product Backend",
  "ConfirmationBridge is product-owned; Product Mode business confirmation is not a Waggle ask shown to ordinary product users",
  "BusinessEffectProposal and ProductCommitResult are separate; final business writes remain Product Backend owned"
] as const;
