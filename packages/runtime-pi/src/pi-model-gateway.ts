import type { RuntimeModelSelection } from "@crewbeelab/waggle-protocol";
import type { Api, Model } from "@earendil-works/pi-ai";
import { getBuiltinModels, getBuiltinProviders } from "@earendil-works/pi-ai/providers/all";

export interface PiModelGatewayBindingPlan {
  readonly providerId: string;
  readonly model: string;
  readonly baseUrl?: string;
  readonly credentialRef?: RuntimeModelSelection["credentialRef"];
  readonly authStorage: "waggle_model_gateway_short_lived_auth";
  readonly modelRegistry: "waggle_model_gateway_registry";
  readonly rawProviderKeysAvailableToRunner: false;
  readonly signedInternalProviderBridge: "allowed_if_signed";
}

export function createPiModelGatewayBindingPlan(model: RuntimeModelSelection): PiModelGatewayBindingPlan {
  return {
    providerId: model.providerId,
    model: model.model,
    ...(model.baseUrl === undefined ? {} : { baseUrl: model.baseUrl }),
    ...(model.credentialRef === undefined ? {} : { credentialRef: model.credentialRef }),
    authStorage: "waggle_model_gateway_short_lived_auth",
    modelRegistry: "waggle_model_gateway_registry",
    rawProviderKeysAvailableToRunner: false,
    signedInternalProviderBridge: "allowed_if_signed"
  };
}

export interface PiModelGatewayResolvedModel {
  readonly model: Model<Api>;
  readonly apiKey?: string;
  readonly credentialRef?: RuntimeModelSelection["credentialRef"];
  readonly mode: "provider" | "local_faux";
  readonly rawProviderKeysAvailableToRunner: false;
}

export interface PiModelGateway {
  resolve(selection: RuntimeModelSelection): Promise<PiModelGatewayResolvedModel>;
}

export interface PiModelGatewayCredentialResolveInput {
  readonly selection: RuntimeModelSelection;
  readonly credentialRef: NonNullable<RuntimeModelSelection["credentialRef"]>;
}

export type PiModelGatewayCredentialResolver = (input: PiModelGatewayCredentialResolveInput) => string | undefined | Promise<string | undefined>;

export interface EnvironmentPiModelGatewayOptions {
  readonly env?: Record<string, string | undefined>;
  readonly secretStoreCredentialResolver?: PiModelGatewayCredentialResolver;
  readonly productIntegrationCredentialResolver?: PiModelGatewayCredentialResolver;
}

export class EnvironmentPiModelGateway implements PiModelGateway {
  private readonly env: Record<string, string | undefined>;
  private readonly secretStoreCredentialResolver: PiModelGatewayCredentialResolver | undefined;
  private readonly productIntegrationCredentialResolver: PiModelGatewayCredentialResolver | undefined;

  constructor(options: EnvironmentPiModelGatewayOptions = {}) {
    this.env = options.env ?? process.env;
    this.secretStoreCredentialResolver = options.secretStoreCredentialResolver;
    this.productIntegrationCredentialResolver = options.productIntegrationCredentialResolver;
  }

  async resolve(selection: RuntimeModelSelection): Promise<PiModelGatewayResolvedModel> {
    if (selection.providerId === "local_faux") {
      return {
        model: createOpenAICompatibleModel(selection, "local_faux"),
        mode: "local_faux",
        rawProviderKeysAvailableToRunner: false
      };
    }
    const apiKey = await this.resolveApiKey(selection);
    if (apiKey === undefined && !allowsAmbientCredential(selection)) {
      throw new Error(`model credential ref unresolved for provider=${selection.providerId} model=${selection.model} credentialKind=${selection.credentialRef?.kind ?? "none"}`);
    }
    return {
      model: resolvePiModel(selection),
      ...(apiKey === undefined ? {} : { apiKey }),
      ...(selection.credentialRef === undefined ? {} : { credentialRef: selection.credentialRef }),
      mode: "provider",
      rawProviderKeysAvailableToRunner: false
    };
  }

  private async resolveApiKey(selection: RuntimeModelSelection): Promise<string | undefined> {
    const credentialRef = selection.credentialRef;
    if (credentialRef === undefined) {
      return undefined;
    }
    if (credentialRef.kind === "env") {
      return normalizeResolvedApiKey(this.env[credentialRef.ref]);
    }
    const resolver = credentialRef.kind === "secret_store" ? this.secretStoreCredentialResolver : this.productIntegrationCredentialResolver;
    if (resolver === undefined) {
      return undefined;
    }
    try {
      const value = await resolver({ selection, credentialRef });
      return normalizeResolvedApiKey(value);
    } catch {
      return undefined;
    }
  }
}

function normalizeResolvedApiKey(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

export function createEnvironmentPiModelGateway(options: EnvironmentPiModelGatewayOptions = {}): PiModelGateway {
  return new EnvironmentPiModelGateway(options);
}

function resolvePiModel(selection: RuntimeModelSelection): Model<Api> {
  const knownProvider = getBuiltinProviders().find((provider) => provider === selection.providerId);
  const knownModel = knownProvider === undefined ? undefined : getBuiltinModels(knownProvider).find((model) => model.id === selection.model);
  const baseModel = knownModel ?? createOpenAICompatibleModel(selection, selection.providerId);
  const resolved: Model<Api> = {
    ...baseModel,
    id: selection.model,
    provider: selection.providerId,
    ...(selection.baseUrl === undefined ? {} : { baseUrl: selection.baseUrl })
  };
  return applyBigModelCompatOverrides(resolved);
}

function createOpenAICompatibleModel(selection: RuntimeModelSelection, providerId: string): Model<Api> {
  const model: Model<Api> = {
    id: selection.model,
    name: selection.model,
    api: apiForProviderKind(selection.providerKind),
    provider: providerId,
    baseUrl: selection.baseUrl ?? defaultBaseUrl(providerId),
    reasoning: selection.thinkingLevel !== "off",
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 200000,
    maxTokens: 131072
  };
  return applyBigModelCompatOverrides(providerId === "zai" ? { ...model, compat: { supportsDeveloperRole: false, thinkingFormat: "zai", zaiToolStream: true } } : model);
}

function apiForProviderKind(kind: RuntimeModelSelection["providerKind"]): Api {
  if (kind === "openai-responses") return "openai-responses";
  if (kind === "anthropic-messages") return "anthropic-messages";
  if (kind === "google-generative-ai") return "google-generative-ai";
  if (kind === "google-vertex") return "google-vertex";
  if (kind === "bedrock-converse") return "bedrock-converse-stream";
  return "openai-completions";
}

function defaultBaseUrl(providerId: string): string {
  if (providerId === "local_faux") return "http://127.0.0.1/v1";
  if (providerId === "zai") return "https://api.z.ai/api/coding/paas/v4";
  if (providerId === "ollama") return "http://127.0.0.1:11434/v1";
  throw new Error(`custom model provider requires baseUrl: provider=${providerId}`);
}

function allowsAmbientCredential(selection: RuntimeModelSelection): boolean {
  return selection.providerKind === "ollama" || selection.providerId === "ollama" || selection.providerId === "amazon-bedrock" || selection.providerId === "google-vertex";
}

function applyBigModelCompatOverrides(model: Model<Api>): Model<Api> {
  if (model.provider !== "zai" || !model.baseUrl.includes("open.bigmodel.cn")) {
    return model;
  }
  return {
    ...model,
    compat: {
      ...(typeof model.compat === "object" && model.compat !== null ? model.compat : {}),
      supportsDeveloperRole: false,
      thinkingFormat: "zai",
      zaiToolStream: true,
      supportsStrictMode: false
    }
  };
}
