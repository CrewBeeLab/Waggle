export type RetryPolicy = { readonly maxAttempts: number; readonly backoffMs?: number; readonly maxRetries?: number; readonly retryableStatus?: readonly number[] };

export type RedactionPolicy = string;

export type BusinessEffectType = "read" | "draft" | "propose" | "write" | "destructive" | "event" | "system" | "business_effect_commit" | string;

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

export interface ProductIntegrationManifestV06 {
  readonly schemaVersion?: "waggle.product-integration.v0.6" | "waggle.product-integration.v1";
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
    readonly waggleMayStoreBusinessObjects: false;
    readonly waggleMayStoreSummaries: boolean;
    readonly waggleMayStoreTracePayloads: "none" | "redacted" | "summary";
    readonly piiPolicy?: "none" | "redact" | "hash" | "product_owned";
  };
}

export type ProductIntegrationManifest = ProductIntegrationManifestV06;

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

export const productIntegrationV06Contract = {
  schemaVersion: "waggle.product-integration.v0.6",
  ownsProductAccessContract: true,
  businessDatabaseOwner: "product_backend",
  productCredentialVisibility: "tool_proxy_only",
  requiredBoundaries: ["toolProvider", "callback", "contextProvider", "confirmationBridge", "dataBoundary"]
} as const;
