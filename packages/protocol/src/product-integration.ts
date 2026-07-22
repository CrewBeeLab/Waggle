import type { ToolDefinition } from "./tool.js";

export type RetryPolicy = { readonly maxAttempts: number; readonly backoffMs?: number; readonly maxRetries?: number; readonly retryableStatus?: readonly number[] };

export type RedactionPolicy = string;

export type BusinessEffectType = "read" | "draft" | "propose" | "write" | "destructive" | "event" | "system" | "business_effect_commit" | string;

export type ProviderAuthMode = "hmac" | "mTLS" | "service_token" | "none";

export type ConfirmationOwner = "waggle" | "product" | "none";

export type ProductModePermissionDecision = "allow" | "deny" | "product_confirmation_required";

export type ProviderInstallationStatus = "pending" | "active" | "suspended" | "deprecated";


export type ProviderAvailabilityStatus = "active" | "disabled";

export type ProviderHealthStatus = "ok" | "healthy" | "degraded" | "critical" | "not_verified" | "suspended" | "unknown";

export type ContextDefinitionType = "snapshot" | "summary" | "refs" | "controlled_search" | "range";

export type ContextFreshness = "run_start" | "on_demand" | "session_start" | "cached";

export type ContextEvidencePolicy = "store_snapshot" | "store_ref_hash" | "store_summary_only" | "none";

export type ProviderToolEffect = "read" | "propose" | "write" | "destructive" | "execute" | "external";

export type ProviderRiskLevel = "low" | "medium" | "high" | "critical";

export type ProviderCapabilityDecision = "allow" | "deny" | "ask" | "product_confirmation_required";

export type CallbackEventType =
  | "run.lifecycle"
  | "run.progress"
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

export type ProviderTransportProtocol = "http";

export interface ProviderTransportDefinition {
  readonly protocol: ProviderTransportProtocol;
  readonly baseUrl?: string;
  readonly healthPath?: string;
  readonly capabilitiesResolvePath?: string;
  readonly toolsInvokePath?: string;
  readonly contextsFetchPath?: string;
  readonly callbacksDeliverPath?: string;
  readonly confirmationsDescribePath?: string;
  readonly auth: {
    readonly mode: ProviderAuthMode;
    readonly audience?: string;
    readonly credentialScope: "provider_transport_only" | "product_backend_only";
  };
}

export interface ProviderTransportConfig extends ProviderTransportDefinition {}

export interface CallbackEventDefinition {
  readonly eventType: string;
  readonly schemaRef: string;
  readonly delivery?: "outbox_retry" | "fire_and_forget";
  readonly description?: string;
}

export interface ProviderRiskDefaults {
  readonly read?: ProviderCapabilityDecision;
  readonly propose?: ProviderCapabilityDecision;
  readonly write?: ProviderCapabilityDecision;
  readonly destructive?: ProviderCapabilityDecision;
  readonly execute?: ProviderCapabilityDecision;
  readonly external?: ProviderCapabilityDecision;
}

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
  readonly schemaVersion: "waggle.provider-bundle.v0.2" | string;
  readonly providerId: string;
  readonly version: string;
  readonly displayName: string;
  readonly metadata?: {
    readonly productFamily?: string;
    readonly description?: string;
    readonly owner?: string;
    readonly docsUrl?: string;
    readonly supportContact?: string;
  };
  readonly transport: ProviderTransportDefinition;
  readonly capabilities: {
    readonly tools?: readonly ToolDefinition[];
    readonly contexts?: readonly ContextDefinition[];
    readonly callbacks?: readonly CallbackEventDefinition[];
    readonly confirmations?: readonly ConfirmationBridgeDefinition[];
  };
  readonly compatibility: {
    readonly waggleProtocol: string;
    readonly providerSchema: string;
  };
  readonly riskDefaults?: ProviderRiskDefaults;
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
  readonly transport: ProviderTransportConfig;
  readonly health: Record<string, unknown>;
  readonly contractTestResult?: Record<string, unknown>;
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
  readonly transport: ProviderTransportConfig;
}

export interface ProviderInstallationsResponse {
  readonly providerInstallations: readonly ProviderInstallation[];
}

export interface ProviderAvailabilityScopeExternalSystem {
  readonly type: "external_system";
  readonly externalSystemId: string;
}

export interface ProviderAvailabilityScopeTenant {
  readonly type: "tenant";
  readonly tenantRef: string;
}

export interface ProviderAvailabilityScopeProject {
  readonly type: "project";
  readonly projectId: string;
}

export interface ProviderAvailabilityScopeActor {
  readonly type: "actor";
  readonly actorRef: string;
}

export type ProviderAvailabilityScope = ProviderAvailabilityScopeExternalSystem | ProviderAvailabilityScopeTenant | ProviderAvailabilityScopeProject | ProviderAvailabilityScopeActor;

export interface ProviderPolicyHints {
  readonly contextMaxBytes?: number;
  readonly contextFreshness?: "run_start" | "on_demand";
  readonly proposalLimits?: {
    readonly maxEffects: number;
  };
  readonly [key: string]: unknown;
}

export interface ProviderAvailability {
  readonly id: string;
  readonly providerInstallationId: string;
  readonly scope: ProviderAvailabilityScope;
  readonly allowedProviderFamilies?: readonly string[];
  readonly allowedCapabilities?: readonly string[];
  readonly policyHints?: ProviderPolicyHints;
  readonly status: ProviderAvailabilityStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateProviderAvailabilityRequest {
  readonly providerInstallationId: string;
  readonly scope: ProviderAvailabilityScope;
  readonly allowedProviderFamilies?: readonly string[];
  readonly allowedCapabilities?: readonly string[];
  readonly policyHints?: ProviderPolicyHints;
  readonly status?: ProviderAvailabilityStatus;
}

export interface PatchProviderAvailabilityRequest {
  readonly allowedProviderFamilies?: readonly string[];
  readonly allowedCapabilities?: readonly string[];
  readonly policyHints?: ProviderPolicyHints;
  readonly status?: ProviderAvailabilityStatus;
}

export interface ProviderAvailabilityResponse {
  readonly providerAvailability: readonly ProviderAvailability[];
}

export interface AgentPackageProviderRequirement {
  readonly agentPackageId: string;
  readonly version: string;
  readonly requiredTools?: readonly string[];
  readonly optionalTools?: readonly string[];
  readonly requiredContexts?: readonly string[];
  readonly optionalContexts?: readonly string[];
  readonly requiredCallbacks?: readonly string[];
  readonly optionalCallbacks?: readonly string[];
  readonly requiredConfirmationBridges?: readonly string[];
  readonly optionalConfirmationBridges?: readonly string[];
  readonly businessEffects?: {
    readonly mode: "none" | "proposal_only" | "product_commit_after_confirmation";
    readonly confirmationOwner: "waggle" | "product";
  };
}

export interface SessionProviderProfile {
  readonly id: string;
  readonly projectId: string;
  readonly sessionId: string;
  readonly agentPackageId: string;
  readonly profileName: string;
  readonly enabledOptionalTools?: readonly string[];
  readonly enabledOptionalContexts?: readonly string[];
  readonly enabledOptionalCallbacks?: readonly string[];
  readonly selectedConfirmationBridge?: string;
  readonly policyOverrides?: ProviderPolicyHints;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateSessionProviderProfileRequest {
  readonly profileName: string;
  readonly enabledOptionalTools?: readonly string[];
  readonly enabledOptionalContexts?: readonly string[];
  readonly enabledOptionalCallbacks?: readonly string[];
  readonly selectedConfirmationBridge?: string;
  readonly policyOverrides?: ProviderPolicyHints;
}

export type PatchSessionProviderProfileRequest = Partial<CreateSessionProviderProfileRequest>;

export interface RunProviderRequest {
  readonly requestedTools?: readonly string[];
  readonly requestedContexts?: readonly string[];
  readonly requestedCallbacks?: readonly string[];
  readonly requestedConfirmationBridge?: string;
  readonly contextHints?: Record<string, unknown>;
  readonly businessEffectHints?: Record<string, unknown>;
  readonly reason?: string;
}

export interface ProviderSurfaceExplain {
  readonly code: string;
  readonly level: "info" | "warning" | "error";
  readonly message: string;
  readonly details?: Record<string, unknown>;
}

export interface ResolvedToolCapability {
  readonly toolName: string;
  readonly providerId: string;
  readonly providerInstallationId: string;
  readonly inputSchemaHash: string;
  readonly outputSchemaHash: string;
  readonly effect: ProviderToolEffect;
  readonly riskLevel: ProviderRiskLevel;
  readonly defaultDecision: ProviderCapabilityDecision;
  readonly confirmationOwner: ConfirmationOwner;
  readonly idempotencyRequired: boolean;
  readonly rateLimitPolicyRef?: string;
  readonly redactionPolicyRef?: string;
  readonly auditPolicyRef?: string;
  readonly agentCallable: boolean;
  readonly requiresConfirmedProposal?: boolean;
}

export interface ResolvedContextCapability {
  readonly contextKey: string;
  readonly providerId: string;
  readonly providerInstallationId: string;
  readonly type: ContextDefinitionType;
  readonly inputSchemaHash?: string;
  readonly outputSchemaHash: string;
  readonly maxBytes?: number;
  readonly maxItems?: number;
  readonly freshness: ContextFreshness;
  readonly redactionPolicyRef: string;
  readonly evidencePolicy: ContextEvidencePolicy;
}

export interface ResolvedCallbackCapability {
  readonly eventType: string;
  readonly providerId: string;
  readonly providerInstallationId: string;
  readonly endpointRef: string;
  readonly delivery: "outbox_retry" | "fire_and_forget";
  readonly schemaHash: string;
  readonly idempotencyRequired: true;
}

export interface ResolvedConfirmationCapability {
  readonly bridgeName: string;
  readonly providerId: string;
  readonly providerInstallationId: string;
  readonly proposalTypes: readonly string[];
  readonly supportedDecisions: readonly ("approve" | "reject" | "revise_via_chat" | "expire")[];
  readonly schemaHash: string;
  readonly confirmationOwner: "product";
}

export interface RunProviderSurface {
  readonly id: string;
  readonly runId: string;
  readonly projectId: string;
  readonly sessionId: string;
  readonly agentPackageId: string;
  readonly actorRef: string;
  readonly providerInstallations: readonly {
    readonly installationId: string;
    readonly providerId: string;
    readonly providerVersion: string;
    readonly healthAtResolution: ProviderHealthStatus;
  }[];
  readonly tools: readonly ResolvedToolCapability[];
  readonly contexts: readonly ResolvedContextCapability[];
  readonly callbacks: readonly ResolvedCallbackCapability[];
  readonly confirmations: readonly ResolvedConfirmationCapability[];
  readonly policyHash: string;
  readonly providerSchemaHash: string;
  readonly resolvedAt: string;
  readonly expiresAt: string;
  readonly explain: readonly ProviderSurfaceExplain[];
}

export interface RunProviderSurfaceResponse {
  readonly runProviderSurface: RunProviderSurface;
}

export interface RunProviderSurfaceExplainResponse {
  readonly runId: string;
  readonly explain: readonly ProviderSurfaceExplain[];
}

export interface ProviderRequestSignature {
  readonly mode: ProviderAuthMode;
  readonly value?: string;
  readonly keyId?: string;
}

export interface ProviderResponseSignature {
  readonly mode: ProviderAuthMode;
  readonly value?: string;
  readonly keyId?: string;
}

export interface ProviderError {
  readonly code: string;
  readonly message: string;
  readonly details?: Record<string, unknown>;
}

export interface RedactionSummary {
  readonly level: "none" | "partial" | "full";
  readonly fields?: readonly string[];
  readonly policyRef?: string;
}

export interface ProviderRequestEnvelope<TPayload = unknown> {
  readonly requestId: string;
  readonly providerId: string;
  readonly providerInstallationId: string;
  readonly runRef?: {
    readonly projectId: string;
    readonly sessionId?: string;
    readonly runId?: string;
    readonly agentPackageId?: string;
    readonly actorRef?: string;
    readonly runProviderSurfaceId?: string;
    readonly runPermissionBoundaryId?: string;
  };
  readonly idempotencyKey?: string;
  readonly sentAt: string;
  readonly protocolVersion: string;
  readonly schemaHash?: string;
  readonly payload: TPayload;
  readonly signature: ProviderRequestSignature;
}

export interface ProviderResponseEnvelope<TOutput = unknown> {
  readonly requestId: string;
  readonly status: "ok" | "denied" | "degraded" | "error";
  readonly output?: TOutput;
  readonly error?: ProviderError;
  readonly auditRef?: string;
  readonly redactionSummary?: RedactionSummary;
  readonly producedAt: string;
  readonly signature?: ProviderResponseSignature;
}

export interface ProviderCapabilityResolvePayload {
  readonly project: {
    readonly projectId: string;
    readonly externalRef?: string;
    readonly external?: {
      readonly provider?: string;
      readonly tenantRef?: string;
      readonly projectRef?: string;
    };
  };
  readonly session?: {
    readonly sessionId: string;
    readonly agentPackageId: string;
    readonly sessionProviderProfileId?: string;
  };
  readonly run: {
    readonly runId: string;
    readonly agentPackageId: string;
    readonly actorRef: string;
    readonly taskKind?: string;
    readonly requestedTools?: readonly string[];
    readonly requestedContexts?: readonly string[];
    readonly requestedCallbacks?: readonly string[];
    readonly requestedConfirmationBridge?: string;
    readonly contextHints?: Record<string, unknown>;
  };
  readonly packageRequirements: AgentPackageProviderRequirement;
  readonly boundaryDraft: {
    readonly confirmationOwner: "waggle" | "product";
    readonly directMode: boolean;
    readonly productMode: boolean;
  };
}

export interface ProviderCapabilityResolveOutput {
  readonly enabledTools?: readonly string[];
  readonly enabledContexts?: readonly string[];
  readonly enabledCallbacks?: readonly string[];
  readonly enabledConfirmationBridges?: readonly string[];
  readonly policyHints?: {
    readonly rateLimits?: Record<string, unknown>;
    readonly redactionPolicies?: Record<string, string>;
    readonly contextFreshness?: Record<string, "run_start" | "on_demand">;
    readonly confirmationRequired?: readonly string[];
  };
  readonly productVisibility?: {
    readonly exposeToolNameToUser: false;
    readonly userVisibleCapabilitySummary?: string;
  };
  readonly expiresAt?: string;
}

export interface ToolInvokePayload {
  readonly toolCallId: string;
  readonly toolName: string;
  readonly input: unknown;
  readonly schemaHash: string;
  readonly boundaryHash: string;
  readonly productMode: boolean;
  readonly directMode: boolean;
}

export interface ToolInvokeOutput {
  readonly toolCallId: string;
  readonly result: unknown;
  readonly resultSchemaHash: string;
  readonly userVisibleText?: string;
  readonly auditRef?: string;
}

export interface ContextFetchPayload {
  readonly contextFetchId: string;
  readonly contextKey: string;
  readonly input?: unknown;
  readonly maxBytes?: number;
  readonly maxItems?: number;
  readonly freshness: "run_start" | "on_demand" | "cached";
}

export interface ContextFetchOutput {
  readonly contextKey: string;
  readonly value: unknown;
  readonly snapshotVersion?: string;
  readonly evidence?: {
    readonly policy: ContextEvidencePolicy;
    readonly hash?: string;
    readonly summary?: string;
    readonly ref?: string;
  };
}

export interface CallbackDeliverPayload {
  readonly eventId: string;
  readonly eventType: string;
  readonly sequence: number;
  readonly runId: string;
  readonly payload: unknown;
  readonly idempotencyKey: string;
}

export interface CallbackDeliverOutput {
  readonly accepted: boolean;
  readonly productEventRef?: string;
  readonly duplicate?: boolean;
}

export interface UserVisibleBusinessEffect {
  readonly effectId: string;
  readonly userVisibleSummary: string;
  readonly draft?: unknown;
}

export interface ConfirmationDescribePayload {
  readonly proposalId: string;
  readonly proposalType: string;
  readonly proposal: unknown;
  readonly requestedBridge: string;
}

export interface ConfirmationDescribeOutput {
  readonly cardKind: string;
  readonly title: string;
  readonly summary: string;
  readonly userVisibleEffects: readonly UserVisibleBusinessEffect[];
  readonly supportedDecisions: readonly ("approve" | "reject" | "revise_via_chat" | "expire")[];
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
