export type RetryPolicy = { readonly maxAttempts: number; readonly backoffMs?: number; readonly maxRetries?: number; readonly retryableStatus?: readonly number[] };

export type RedactionPolicy = string;

export type BusinessEffectType = "read" | "draft" | "propose" | "write" | "destructive" | "event" | "system" | "business_effect_commit" | string;

export type ProductToolProviderProtocol = "http" | "grpc" | "mcp_adapter" | "internal";

export type ProductCallbackProtocol = "webhook" | "sse" | "polling" | "none";

export type ProductIntegrationAuth = "hmac" | "mTLS" | "service_token" | "none";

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

export const productIntegrationV06Contract = {
  schemaVersion: "waggle.product-integration.v0.6",
  ownsProductAccessContract: true,
  businessDatabaseOwner: "product_backend",
  productCredentialVisibility: "tool_proxy_only",
  requiredBoundaries: ["toolProvider", "callback", "contextProvider", "confirmationBridge", "dataBoundary"]
} as const;
