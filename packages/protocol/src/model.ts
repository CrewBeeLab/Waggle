export type ModelCredentialRefKind = "env" | "secret_store" | "product_integration";

export interface ModelCredentialRef {
  readonly kind: ModelCredentialRefKind;
  readonly ref: string;
  readonly productId?: string;
}

export interface ModelSelection {
  readonly providerId: string;
  readonly model: string;
  readonly baseUrl?: string;
  readonly credentialRef?: ModelCredentialRef;
  readonly thinkingLevel?: "off" | "minimal" | "low" | "medium" | "high" | "xhigh";
}

export interface ResolvedRuntimeModelSelection extends ModelSelection {
  readonly gateway: "waggle_model_gateway";
  readonly source: "waggle_default" | "run_request";
  readonly rawProviderKeysAvailableToRunner: false;
}
