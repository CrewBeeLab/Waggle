import { createHash } from "node:crypto";
import type { ModelCatalog, ModelCatalogProvider, ModelProviderKind } from "@crewbeelab/waggle-protocol";
import { findEnvKeys, getModels, getProviders } from "@earendil-works/pi-ai";
import type { Api, KnownProvider } from "@earendil-works/pi-ai";

const registryVersion = "pi-ai@0.74.0";

export function createPiModelCatalog(now = new Date().toISOString()): ModelCatalog {
  const providers = getProviders().map(toCatalogProvider);
  const version = `sha256:${createHash("sha256").update(JSON.stringify(providers)).digest("hex")}`;
  return {
    version,
    generatedAt: now,
    source: { id: "pi-ai-model-registry", version: registryVersion },
    providers
  };
}

function toCatalogProvider(providerId: KnownProvider): ModelCatalogProvider {
  const models = getModels(providerId);
  const firstModel = models[0];
  const baseURLs = new Set(models.map((model) => model.baseUrl));
  return {
    id: providerId,
    displayName: displayName(providerId),
    kind: providerKind(firstModel?.api),
    ...(baseURLs.size === 1 && firstModel !== undefined ? { defaultBaseURL: firstModel.baseUrl } : {}),
    credentialEnvKeys: findEnvKeys(providerId) ?? [],
    models: Object.fromEntries(models.map((model) => [model.id, {
      name: model.name,
      providerKind: providerKind(model.api),
      supportsReasoning: model.reasoning,
      supportsVision: model.input.includes("image"),
      contextWindow: model.contextWindow,
      maxOutputTokens: model.maxTokens
    }]))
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

function displayName(providerId: string): string {
  const names: Readonly<Record<string, string>> = {
    "amazon-bedrock": "Amazon Bedrock",
    "azure-openai-responses": "Azure OpenAI",
    "github-copilot": "GitHub Copilot",
    "google-vertex": "Google Vertex AI",
    "openai-codex": "OpenAI Codex",
    "openrouter": "OpenRouter",
    "vercel-ai-gateway": "Vercel AI Gateway",
    "zai": "Z.ai"
  };
  return names[providerId] ?? providerId.split("-").map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`).join(" ");
}
