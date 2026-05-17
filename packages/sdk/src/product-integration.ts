export interface ProductIntegrationManifest {
  readonly schemaVersion: "beeloop.product-integration.v0.5";
  readonly productId: string;
  readonly displayName: string;
  readonly version: string;
  readonly toolProvider: {
    readonly baseUrl: string;
    readonly auth: "hmac" | "mTLS" | "service_token" | "none";
    readonly allowedToolNamespaces: readonly string[];
    readonly timeoutMs: number;
    readonly retryPolicy: { readonly maxAttempts: number; readonly backoffMs: number };
  };
  readonly callback: {
    readonly protocol: "webhook" | "sse" | "none";
    readonly url?: string;
    readonly auth: "hmac" | "mTLS" | "none";
  };
  readonly contextProvider: {
    readonly acceptedContextKeys: readonly string[];
    readonly maxContextBytes: number;
    readonly redactionPolicy: string;
  };
  readonly confirmationBridge: {
    readonly type: "product_owned" | "beeloop_dev_only" | "none";
    readonly requiredForEffects: readonly string[];
  };
  readonly dataBoundary: {
    readonly beeLoopMayStoreBusinessObjects: false;
    readonly beeLoopMayStoreSummaries: boolean;
    readonly beeLoopMayStoreTracePayloads: "none" | "redacted" | "summary";
  };
}
