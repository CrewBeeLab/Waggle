import type { RuntimeModelSelection } from "@crewbeelab/waggle-protocol";
import { getModels } from "@earendil-works/pi-ai";
import type { Api, Model } from "@earendil-works/pi-ai";

export interface PiModelGatewayBindingPlan {
  readonly providerId: string;
  readonly model: string;
  readonly baseUrl?: string;
  readonly credentialRef?: RuntimeModelSelection["credentialRef"];
  readonly authStorage: "waggle_model_gateway_short_lived_auth";
  readonly modelRegistry: "waggle_model_gateway_registry";
  readonly rawProviderKeysAvailableToRunner: false;
  readonly signedInternalProviderBridge: "allowed_if_signed";
  readonly implementationStatus: "contract_skeleton";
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
    signedInternalProviderBridge: "allowed_if_signed",
    implementationStatus: "contract_skeleton"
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

export interface EnvironmentPiModelGatewayOptions {
  readonly env?: Record<string, string | undefined>;
}

export class EnvironmentPiModelGateway implements PiModelGateway {
  private readonly env: Record<string, string | undefined>;

  constructor(options: EnvironmentPiModelGatewayOptions = {}) {
    this.env = options.env ?? process.env;
  }

  async resolve(selection: RuntimeModelSelection): Promise<PiModelGatewayResolvedModel> {
    if (selection.providerId === "local_faux") {
      return {
        model: createOpenAICompatibleModel(selection, "local_faux"),
        mode: "local_faux",
        rawProviderKeysAvailableToRunner: false
      };
    }
    const apiKey = this.resolveApiKey(selection);
    if (apiKey === undefined) {
      throw new Error(`model credential ref unresolved for provider=${selection.providerId} model=${selection.model}`);
    }
    return {
      model: resolvePiModel(selection),
      apiKey,
      ...(selection.credentialRef === undefined ? {} : { credentialRef: selection.credentialRef }),
      mode: "provider",
      rawProviderKeysAvailableToRunner: false
    };
  }

  private resolveApiKey(selection: RuntimeModelSelection): string | undefined {
    if (selection.credentialRef === undefined) {
      return undefined;
    }
    if (selection.credentialRef.kind !== "env") {
      throw new Error(`unsupported model credential ref kind: ${selection.credentialRef.kind}`);
    }
    const value = this.env[selection.credentialRef.ref];
    return typeof value === "string" && value.length > 0 ? value : undefined;
  }
}

export function createEnvironmentPiModelGateway(options: EnvironmentPiModelGatewayOptions = {}): PiModelGateway {
  return new EnvironmentPiModelGateway(options);
}

function resolvePiModel(selection: RuntimeModelSelection): Model<Api> {
  const knownModel = selection.providerId === "zai" ? getModels("zai").find((model) => model.id === selection.model) : undefined;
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
    api: "openai-completions",
    provider: providerId,
    baseUrl: selection.baseUrl ?? "https://open.bigmodel.cn/api/coding/paas/v4",
    reasoning: selection.thinkingLevel !== "off",
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 200000,
    maxTokens: 131072
  };
  return applyBigModelCompatOverrides(providerId === "zai" ? { ...model, compat: { supportsDeveloperRole: false, thinkingFormat: "zai", zaiToolStream: true } } : model);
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
