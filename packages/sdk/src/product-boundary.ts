import type { JsonObject } from "./json.js";

export interface ProductBoundaryManifest {
  readonly productId: string;
  readonly displayName: string;
  readonly version: string;
  readonly callback: {
    readonly url: string;
    readonly auth: "hmac" | "mTLS" | "none";
    readonly retryPolicy: {
      readonly maxAttempts: number;
      readonly backoffMs: number;
    };
  };
  readonly toolProvider: {
    readonly baseUrl: string;
    readonly auth: "hmac" | "mTLS" | "service_token";
    readonly allowedToolNamespaces: readonly string[];
  };
  readonly businessEffects: {
    readonly owner: "product_backend";
    readonly directWriteByAgentAllowed: false;
    readonly confirmationBridgeRequiredFor: readonly string[];
  };
  readonly dataBoundary: {
    readonly beeLoopMayStoreBusinessObjects: false;
    readonly beeLoopMayStoreSummaries: boolean;
    readonly beeLoopMayStoreTracePayloads: "none" | "redacted" | "summary";
  };
}

export interface DomainArtifactRef {
  readonly kind: "DomainArtifactRef";
  readonly productId: string;
  readonly artifactType: string;
  readonly artifactId: string;
  readonly summary?: string;
  readonly metadata?: JsonObject;
}

export interface BusinessEffect {
  readonly effectId: string;
  readonly runId: string;
  readonly toolCallId: string;
  readonly productId: string;
  readonly effectType: "read" | "draft" | "propose" | "write_requested" | "event";
  readonly status: "none" | "proposed" | "requires_confirmation" | "confirmed_by_product" | "rejected";
  readonly artifactRef?: DomainArtifactRef;
  readonly confirmationRef?: string;
  readonly createdAt: string;
}
