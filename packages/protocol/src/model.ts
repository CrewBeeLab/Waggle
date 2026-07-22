export type ModelCredentialRefKind = "env" | "secret_store" | "product_integration";

export interface ModelCredentialRef {
  readonly kind: ModelCredentialRefKind;
  readonly ref: string;
  readonly productId?: string;
}

export interface ModelSelection {
  readonly providerId: string;
  readonly model: string;
  readonly providerKind?: ModelProviderKind;
  readonly baseUrl?: string;
  readonly credentialRef?: ModelCredentialRef;
  readonly thinkingLevel?: "off" | "minimal" | "low" | "medium" | "high" | "xhigh";
}

export type ModelProviderKind = "openai-responses" | "openai-chat-completions" | "anthropic-messages" | "google-generative-ai" | "google-vertex" | "bedrock-converse" | "openai-compatible" | "ollama" | "custom";

export interface ModelDefinition {
  readonly name?: string;
  readonly providerKind?: ModelProviderKind;
  readonly status?: "stable" | "preview" | "deprecated";
  readonly supportsToolCalling?: boolean;
  readonly supportsReasoning?: boolean;
  readonly supportsVision?: boolean;
  readonly supportsJsonSchema?: boolean;
  readonly contextWindow?: number;
  readonly maxOutputTokens?: number;
}

export interface ModelCatalogProvider {
  readonly id: string;
  readonly displayName: string;
  readonly kind: ModelProviderKind;
  readonly defaultBaseURL?: string;
  readonly credentialEnvKeys: readonly string[];
  readonly models: Readonly<Record<string, ModelDefinition>>;
}

export interface ModelCatalog {
  readonly version: string;
  readonly generatedAt: string;
  readonly source: { readonly id: string; readonly version: string };
  readonly providers: readonly ModelCatalogProvider[];
}

export interface ModelProviderConfig {
  readonly id: string;
  readonly displayName: string;
  readonly kind: ModelProviderKind;
  readonly baseURL?: string;
  readonly models: Readonly<Record<string, ModelDefinition>>;
  readonly options?: {
    readonly defaultHeaders?: Readonly<Record<string, string>>;
    readonly timeoutMs?: number;
    readonly streamIdleTimeoutMs?: number;
    readonly requestMaxRetries?: number;
    readonly supportsToolCalling?: boolean;
    readonly supportsReasoning?: boolean;
    readonly supportsVision?: boolean;
    readonly supportsJsonSchema?: boolean;
  };
  readonly credentialPolicy: {
    readonly acceptedSources: readonly ModelCredentialSource[];
    readonly defaultEnvKey?: string;
    readonly allowInlineInConfig: false;
  };
}

export type ModelConnectionScope =
  | { readonly type: "user"; readonly userId: string }
  | { readonly type: "project"; readonly projectId: string }
  | { readonly type: "system" };

export type ModelConnectionCredential =
  | { readonly type: "env_ref"; readonly envKey: string }
  | { readonly type: "secret_ref"; readonly secretRef: string }
  | { readonly type: "none" };

export interface ModelConnection {
  readonly id: string;
  readonly displayName: string;
  readonly providerId: string;
  readonly providerKind: ModelProviderKind;
  readonly scope: ModelConnectionScope;
  readonly baseURL?: string;
  readonly models: Readonly<Record<string, ModelDefinition>>;
  readonly defaultModelId?: string;
  readonly credential: ModelConnectionCredential;
  readonly status: "active" | "disabled";
  readonly source: "catalog" | "custom";
  readonly catalogVersion?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateModelConnectionRequest {
  readonly id?: string;
  readonly displayName: string;
  readonly providerId: string;
  readonly providerKind: ModelProviderKind;
  readonly scope: ModelConnectionScope;
  readonly baseURL?: string;
  readonly models: Readonly<Record<string, ModelDefinition>>;
  readonly defaultModelId?: string;
  readonly credential: ModelConnectionCredential;
  readonly source?: "catalog" | "custom";
  readonly catalogVersion?: string;
}

export interface ModelConnectionsResponse {
  readonly modelConnections: readonly ModelConnection[];
}

export type ModelProfileScope =
  | { readonly type: "user"; readonly userId: string }
  | { readonly type: "project"; readonly projectId: string }
  | { readonly type: "agent_package"; readonly packageId: string; readonly version: string }
  | { readonly type: "session"; readonly sessionId: string };

export interface ModelProfile {
  readonly id: string;
  readonly scope: ModelProfileScope;
  readonly primary: { readonly providerId: string; readonly modelId: string };
  readonly small?: { readonly providerId: string; readonly modelId: string };
  readonly fallback?: readonly { readonly providerId: string; readonly modelId: string; readonly reason?: "rate_limit" | "unavailable" | "cost" | "policy" }[];
  readonly settings?: ModelSettings;
  readonly credentialRef?: string;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export type ModelCredentialSource = "os_keychain" | "secret_store" | "env" | "run_ephemeral" | "none";

export interface ModelCredentialRecord {
  readonly id: string;
  readonly providerId: string;
  readonly scope:
    | { readonly type: "user"; readonly userId: string }
    | { readonly type: "project"; readonly projectId: string }
    | { readonly type: "tenant"; readonly tenantRef: string }
    | { readonly type: "run"; readonly runId: string };
  readonly source: ModelCredentialSource;
  readonly secretRef: string;
  readonly displayName?: string;
  readonly fingerprint: string;
  readonly expiresAt?: string;
  readonly createdAt: string;
  readonly lastUsedAt?: string;
  readonly revokedAt?: string;
}

export interface ModelSettings {
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly reasoningEffort?: "none" | "low" | "medium" | "high";
  readonly verbosity?: "low" | "medium" | "high";
}

export interface RunModelRequest {
  readonly connectionId?: string;
  readonly providerId?: string;
  readonly providerKind?: ModelProviderKind;
  readonly modelId?: string;
  readonly smallModelId?: string;
  readonly baseUrl?: string;
  readonly settings?: ModelSettings;
  readonly credential?:
    | { readonly type: "secret_ref"; readonly secretRef: string }
    | { readonly type: "env_ref"; readonly envKey: string }
    | { readonly type: "inline_api_key"; readonly apiKey: string; readonly persist: false; readonly ttlSeconds?: number };
  readonly reason?: string;
}

export interface RunModelSurface {
  readonly id: string;
  readonly runId: string;
  readonly projectId?: string;
  readonly sessionId: string;
  readonly agentPackageId: string;
  readonly actorRef: string;
  readonly providerId: string;
  readonly providerKind?: ModelProviderKind;
  readonly connectionId?: string;
  readonly catalogVersion?: string;
  readonly modelId: string;
  readonly smallModelId?: string;
  readonly baseURLHash?: string;
  readonly credentialRef?: string;
  readonly credentialSource: ModelCredentialSource;
  readonly credentialFingerprint?: string;
  readonly settings: ModelSettings;
  readonly resolvedFrom: readonly ("agent_package_default" | "project_config" | "user_config" | "session_profile" | "run_model_request" | "server_default")[];
  readonly policyHash: string;
  readonly modelSchemaHash?: string;
  readonly resolvedAt: string;
  readonly expiresAt?: string;
  readonly explain: readonly { readonly decision: "selected" | "denied" | "fallback"; readonly source: string; readonly message: string }[];
}

export interface ModelPermissionRules {
  readonly runModelSurfaceId: string;
  readonly allowedProviderIds: readonly string[];
  readonly allowedModelIds: readonly string[];
  readonly credentialSource: ModelCredentialSource;
  readonly rawCredentialVisibleToRuntime: false;
}

export interface ResolvedRuntimeModelSelection extends ModelSelection {
  readonly gateway: "waggle_model_gateway";
  readonly source: "waggle_default" | "run_request" | "run_model_surface" | "agent_package_default";
  readonly runModelSurfaceId?: string;
  readonly smallModel?: string;
  readonly settings?: ModelSettings;
  readonly rawProviderKeysAvailableToRunner: false;
}
