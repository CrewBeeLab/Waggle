import { createHash } from "node:crypto";
import type { ModelCatalog, ModelCatalogProvider, ModelDefinition, ModelProviderKind } from "@crewbeelab/waggle-protocol";
import type { Api, Model, Provider } from "@earendil-works/pi-ai";
import { findEnvKeys } from "@earendil-works/pi-ai/compat";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";

const registryVersion = "pi-ai@0.80.10";

export function createPiModelCatalog(now = new Date().toISOString()): ModelCatalog {
  const providers = builtinProviders().map(toCatalogProvider);
  const version = `sha256:${createHash("sha256").update(JSON.stringify(providers)).digest("hex")}`;
  return {
    version,
    generatedAt: now,
    source: { id: "pi-ai-model-registry", version: registryVersion },
    providers
  };
}

function toCatalogProvider(provider: Provider): ModelCatalogProvider {
  const models = provider.getModels();
  const firstModel = models[0];
  const baseURLs = new Set(models.map((model) => model.baseUrl));
  return {
    id: provider.id,
    displayName: provider.name,
    kind: providerKind(firstModel?.api),
    ...(baseURLs.size === 1 && firstModel !== undefined ? { defaultBaseURL: firstModel.baseUrl } : {}),
    credentialEnvKeys: findEnvKeys(provider.id) ?? [],
    models: Object.fromEntries(models.map((model) => [model.id, toCatalogModel(model)]))
  };
}

function toCatalogModel(model: Model<Api>): ModelDefinition {
  const compat = model.compat;
  const supportsToolCalling = compat !== undefined && "zaiToolStream" in compat && compat.zaiToolStream === true ? true : undefined;
  const supportsJsonSchema = compat !== undefined && "supportsStrictMode" in compat && typeof compat.supportsStrictMode === "boolean" ? compat.supportsStrictMode : undefined;
  return {
    name: model.name,
    providerKind: providerKind(model.api),
    ...(supportsToolCalling === undefined ? {} : { supportsToolCalling }),
    supportsReasoning: model.reasoning,
    supportsVision: model.input.includes("image"),
    ...(supportsJsonSchema === undefined ? {} : { supportsJsonSchema }),
    contextWindow: model.contextWindow,
    maxOutputTokens: model.maxTokens
  };
}

function providerKind(api: Api | undefined): ModelProviderKind {
  if (api === "openai-responses" || api === "azure-openai-responses" || api === "openai-codex-responses") return "openai-responses";
  if (api === "anthropic-messages") return "anthropic-messages";
  if (api === "google-generative-ai") return "google-generative-ai";
  if (api === "google-vertex") return "google-vertex";
  if (api === "bedrock-converse-stream") return "bedrock-converse";
  return "openai-chat-completions";
}
