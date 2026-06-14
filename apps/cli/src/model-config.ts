import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { JsonObject, RunModelRequest } from "@crewbeelab/waggle-sdk/contracts";

export interface WaggleModelConfig extends JsonObject {
  readonly model?: string;
  readonly small_model?: string;
  readonly provider?: Record<string, WaggleModelProviderConfig>;
}

export interface WaggleModelProviderConfig extends JsonObject {
  readonly name?: string;
  readonly kind?: string;
  readonly options?: {
    readonly baseURL?: string;
    readonly baseUrl?: string;
    readonly apiKey?: string;
  };
  readonly models?: Record<string, JsonObject>;
}

interface ProviderPreset {
  readonly name: string;
  readonly baseURL?: string;
  readonly models?: Record<string, JsonObject>;
}

const providerPresets: Record<string, ProviderPreset> = {
  zai: {
    name: "Zhipu Coding Plan",
    baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
    models: { "glm-5.1": { name: "GLM 5.1" } }
  }
};

export interface ResolvedCliModelConfig {
  readonly config: WaggleModelConfig;
  readonly modelRequest?: RunModelRequest;
  readonly sources: readonly string[];
}

export function readResolvedCliModelConfig(projectRoot: string): ResolvedCliModelConfig {
  const sources: string[] = [];
  const configs = [
    readConfigFile(globalConfigPath(), sources),
    readConfigFile(join(projectRoot, "waggle.json"), sources),
    readConfigFile(join(projectRoot, ".waggle", "config.json"), sources),
    readConfigFile(join(projectRoot, ".waggle", "local.json"), sources)
  ];
  const config = configs.reduce<WaggleModelConfig>((merged, next) => mergeConfig(merged, next), {});
  const modelRequest = toRunModelRequest(config);
  return { config, ...(modelRequest === undefined ? {} : { modelRequest }), sources };
}

export function writeUserModelSelection(input: { readonly model?: string; readonly smallModel?: string }): void {
  const path = globalConfigPath();
  const existing = readJsonConfig(path) ?? {};
  const next: WaggleModelConfig = {
    ...existing,
    ...(input.model === undefined ? {} : { model: input.model }),
    ...(input.smallModel === undefined ? {} : { small_model: input.smallModel })
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(next, null, 2), "utf8");
}

export function writeProviderEnvCredential(input: { readonly providerId: string; readonly envKey: string; readonly baseURL?: string }): void {
  const path = globalConfigPath();
  const existing = readJsonConfig(path) ?? {};
  const providers = { ...(isRecord(existing.provider) ? existing.provider : {}) };
  const currentValue = providers[input.providerId];
  const current = isRecord(currentValue) ? currentValue : {};
  const preset = providerPresets[input.providerId];
  const currentOptions = isRecord(current.options) ? current.options : {};
  const currentModels = isRecord(current.models) ? current.models : {};
  const baseURL = input.baseURL ?? preset?.baseURL;
  providers[input.providerId] = {
    ...current,
    name: typeof current.name === "string" ? current.name : preset?.name ?? input.providerId,
    kind: typeof current.kind === "string" ? current.kind : "openai-compatible",
    options: {
      ...currentOptions,
      ...(baseURL === undefined ? {} : { baseURL }),
      apiKey: `{env:${input.envKey}}`
    },
    ...(preset?.models === undefined && Object.keys(currentModels).length === 0 ? {} : { models: { ...(preset?.models ?? {}), ...currentModels } })
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ ...existing, provider: providers }, null, 2), "utf8");
}

export function writeProviderLocalApiKey(input: { readonly providerId: string; readonly apiKey: string; readonly baseURL?: string }): void {
  const configPath = globalConfigPath();
  const existing = readJsonConfig(configPath) ?? {};
  const providers = { ...(isRecord(existing.provider) ? existing.provider : {}) };
  const currentValue = providers[input.providerId];
  const current = isRecord(currentValue) ? currentValue : {};
  const preset = providerPresets[input.providerId];
  const currentOptions = isRecord(current.options) ? current.options : {};
  const currentModels = isRecord(current.models) ? current.models : {};
  const baseURL = input.baseURL ?? preset?.baseURL;
  providers[input.providerId] = {
    ...current,
    name: typeof current.name === "string" ? current.name : preset?.name ?? input.providerId,
    kind: typeof current.kind === "string" ? current.kind : "openai-compatible",
    options: {
      ...currentOptions,
      ...(baseURL === undefined ? {} : { baseURL }),
      apiKey: `{waggle_auth:${input.providerId}}`
    },
    ...(preset?.models === undefined && Object.keys(currentModels).length === 0 ? {} : { models: { ...(preset?.models ?? {}), ...currentModels } })
  };
  mkdirSync(dirname(configPath), { recursive: true });
  writeFileSync(configPath, JSON.stringify({ ...existing, provider: providers }, null, 2), "utf8");

  const authPath = localAuthPath();
  const auth = readLocalAuth();
  const next = { ...auth, providers: { ...(isRecord(auth.providers) ? auth.providers : {}), [input.providerId]: { apiKey: input.apiKey, updatedAt: new Date().toISOString() } } };
  mkdirSync(dirname(authPath), { recursive: true });
  writeFileSync(authPath, JSON.stringify(next, null, 2), "utf8");
  trySetOwnerOnly(authPath);
}

export function globalConfigPath(): string {
  if (process.env.WAGGLE_CONFIG_HOME !== undefined) return join(process.env.WAGGLE_CONFIG_HOME, "config.json");
  return join(homedir(), ".config", "waggle", "config.json");
}

export function localAuthPath(): string {
  if (process.env.WAGGLE_DATA_HOME !== undefined) return join(process.env.WAGGLE_DATA_HOME, "auth.json");
  return join(homedir(), ".local", "share", "waggle", "auth.json");
}

export function redactRunModelRequest(request: RunModelRequest | undefined): RunModelRequest | undefined {
  if (request?.credential?.type !== "inline_api_key") return request;
  return { ...request, credential: { type: "inline_api_key", apiKey: "[redacted]", persist: false, ...(request.credential.ttlSeconds === undefined ? {} : { ttlSeconds: request.credential.ttlSeconds }) } };
}

export function projectModelConfigTemplate(): WaggleModelConfig {
  return {
    $schema: "https://waggle.dev/config.json",
    model: "zai/glm-5.1",
    small_model: "zai/glm-5.1",
    provider: {
      zai: {
        name: "Z.ai",
        kind: "openai-compatible",
        options: {
          baseURL: "https://open.bigmodel.cn/api/coding/paas/v4",
          apiKey: "{env:ZAI_API_KEY}"
        },
        models: { "glm-5.1": { name: "GLM 5.1" } }
      }
    }
  };
}

function readConfigFile(path: string, sources: string[]): WaggleModelConfig {
  const config = readJsonConfig(path);
  if (config === undefined) return {};
  sources.push(path);
  return config;
}

function readJsonConfig(path: string): WaggleModelConfig | undefined {
  if (!existsSync(path)) return undefined;
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  return isRecord(parsed) ? parsed as WaggleModelConfig : undefined;
}

function mergeConfig(left: WaggleModelConfig, right: WaggleModelConfig): WaggleModelConfig {
  return {
    ...left,
    ...right,
    provider: { ...(left.provider ?? {}), ...(right.provider ?? {}) }
  };
}

function toRunModelRequest(config: WaggleModelConfig): RunModelRequest | undefined {
  const modelRef = typeof config.model === "string" ? parseModelRef(config.model) : undefined;
  if (modelRef === undefined) return undefined;
  const provider = config.provider?.[modelRef.providerId];
  const small = typeof config.small_model === "string" ? parseModelRef(config.small_model) : undefined;
  const baseURL = provider?.options?.baseURL ?? provider?.options?.baseUrl;
  const envKey = parseEnvApiKeyRef(provider?.options?.apiKey);
  const localApiKey = envKey === undefined ? readLocalApiKey(modelRef.providerId, provider?.options?.apiKey) : undefined;
  return {
    providerId: modelRef.providerId,
    modelId: modelRef.modelId,
    ...(small === undefined || small.providerId !== modelRef.providerId ? {} : { smallModelId: small.modelId }),
    ...(baseURL === undefined ? {} : { baseUrl: baseURL }),
    ...(envKey === undefined ? {} : { credential: { type: "env_ref", envKey } }),
    ...(envKey === undefined && localApiKey !== undefined ? { credential: { type: "inline_api_key", apiKey: localApiKey, persist: false } as const } : {}),
    reason: "waggle_desktop_config"
  };
}

function parseModelRef(value: string): { readonly providerId: string; readonly modelId: string } | undefined {
  const separator = value.indexOf("/");
  if (separator <= 0 || separator === value.length - 1) return undefined;
  return { providerId: value.slice(0, separator), modelId: value.slice(separator + 1) };
}

function parseEnvApiKeyRef(value: string | undefined): string | undefined {
  if (value === undefined || value === "none") return undefined;
  if (value.startsWith("{waggle_auth:")) return undefined;
  const match = value.match(/^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$/u);
  if (match === null) throw new Error("waggle model config provider.options.apiKey must be {env:VAR_NAME}; raw API keys are not allowed in config files");
  return match[1];
}

function parseWaggleAuthRef(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const match = value.match(/^\{waggle_auth:([A-Za-z0-9_.-]+)\}$/u);
  return match?.[1];
}

function readLocalApiKey(providerId: string, apiKeyOption: string | undefined): string | undefined {
  const authProviderId = parseWaggleAuthRef(apiKeyOption);
  if (authProviderId === undefined || authProviderId !== providerId) return undefined;
  const auth = readLocalAuth();
  const providers = isRecord(auth.providers) ? auth.providers : {};
  const provider = providers[providerId];
  if (!isRecord(provider)) return undefined;
  return typeof provider.apiKey === "string" && provider.apiKey.length > 0 ? provider.apiKey : undefined;
}

function readLocalAuth(): Record<string, unknown> {
  const path = localAuthPath();
  if (!existsSync(path)) return {};
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  return isRecord(parsed) ? parsed : {};
}

function trySetOwnerOnly(path: string): void {
  try {
    chmodSync(path, 0o600);
  } catch (error) {
    if (process.platform !== "win32") throw error;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function resolveProjectRoot(project: string | undefined): string {
  return resolve(project ?? process.cwd());
}
