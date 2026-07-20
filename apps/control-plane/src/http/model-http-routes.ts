import { randomUUID } from "node:crypto";
import type { CreateModelConnectionRequest, JsonObject, ModelConnection, ModelConnectionCredential, ModelConnectionScope, ModelDefinition, ModelProviderKind } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance } from "fastify";
import { isUnsafeModelBaseUrl } from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterModelHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

export function registerModelHttpRoutes({ app, services }: RegisterModelHttpRoutesInput): void {
  app.get("/waggle/v1/model-catalog", async () => services.modelCatalog);

  app.get("/waggle/v1/model-connections", async () => ({
    modelConnections: await services.storage.repositories.modelConnections.list()
  }));

  app.get<{ Params: { readonly connectionId: string } }>("/waggle/v1/model-connections/:connectionId", async (request, reply) => {
    const connection = await services.storage.repositories.modelConnections.get(request.params.connectionId);
    return connection === undefined ? reply.code(404).send({ error: "model_connection_not_found", connectionId: request.params.connectionId }) : connection;
  });

  app.post("/waggle/v1/model-connections", async (request, reply) => {
    const parsed = parseCreateModelConnectionRequest(request.body);
    if (parsed === undefined) return reply.code(400).send({ error: "invalid_model_connection_request" });
    const catalogProvider = services.modelCatalog.providers.find((provider) => provider.id === parsed.providerId);
    if (parsed.source === "catalog" && catalogProvider === undefined) return reply.code(400).send({ error: "model_catalog_provider_not_found", providerId: parsed.providerId });
    const providerKind = catalogProvider?.kind ?? parsed.providerKind;
    const models = parsed.source === "catalog" && catalogProvider !== undefined ? selectCatalogModels(parsed.models, catalogProvider.models) : parsed.models;
    if (Object.keys(models).length === 0) return reply.code(400).send({ error: "model_connection_requires_models" });
    if (parsed.defaultModelId !== undefined && models[parsed.defaultModelId] === undefined) return reply.code(400).send({ error: "model_connection_default_model_not_found", modelId: parsed.defaultModelId });
    const baseURL = parsed.baseURL ?? catalogProvider?.defaultBaseURL;
    if (requiresBaseURL(providerKind) && baseURL === undefined) return reply.code(400).send({ error: "model_connection_requires_base_url" });
    if (isUnsafeModelBaseUrl(baseURL)) return reply.code(400).send({ error: "unsafe_model_base_url" });
    if (parsed.credential.type === "none" && !allowsCredentiallessConnection(parsed.providerId, providerKind)) return reply.code(400).send({ error: "model_connection_requires_credential_ref" });
    const now = new Date().toISOString();
    const id = parsed.id ?? `mconn_${randomUUID()}`;
    const existing = await services.storage.repositories.modelConnections.get(id);
    const catalogVersion = parsed.source === "catalog" ? services.modelCatalog.version : parsed.catalogVersion;
    const connection: ModelConnection = {
      id,
      displayName: parsed.displayName,
      providerId: parsed.providerId,
      providerKind,
      scope: parsed.scope,
      ...(baseURL === undefined ? {} : { baseURL }),
      models,
      ...(parsed.defaultModelId === undefined ? {} : { defaultModelId: parsed.defaultModelId }),
      credential: parsed.credential,
      status: "active",
      source: parsed.source ?? "custom",
      ...(catalogVersion === undefined ? {} : { catalogVersion }),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    await services.storage.repositories.modelConnections.upsert(connection);
    return reply.code(existing === undefined ? 201 : 200).send(connection);
  });

  app.patch<{ Params: { readonly connectionId: string } }>("/waggle/v1/model-connections/:connectionId", async (request, reply) => {
    const existing = await services.storage.repositories.modelConnections.get(request.params.connectionId);
    if (existing === undefined) return reply.code(404).send({ error: "model_connection_not_found", connectionId: request.params.connectionId });
    const body = asRecord(request.body);
    const status = body.status === "active" || body.status === "disabled" ? body.status : undefined;
    if (status === undefined) return reply.code(400).send({ error: "invalid_model_connection_patch" });
    const updated: ModelConnection = { ...existing, status, updatedAt: new Date().toISOString() };
    await services.storage.repositories.modelConnections.upsert(updated);
    return updated;
  });
}

function parseCreateModelConnectionRequest(value: unknown): CreateModelConnectionRequest | undefined {
  const body = asRecord(value);
  const displayName = readString(body, "displayName");
  const providerId = readString(body, "providerId");
  const providerKind = readProviderKind(body.providerKind);
  const scope = readScope(body.scope);
  const models = readModels(body.models);
  const credential = readCredential(body.credential);
  if (displayName === undefined || providerId === undefined || providerKind === undefined || scope === undefined || models === undefined || credential === undefined) return undefined;
  const id = readString(body, "id");
  const baseURL = readString(body, "baseURL") ?? readString(body, "baseUrl");
  const defaultModelId = readString(body, "defaultModelId");
  const source = body.source === "catalog" || body.source === "custom" ? body.source : "custom";
  const catalogVersion = readString(body, "catalogVersion");
  return { ...(id === undefined ? {} : { id }), displayName, providerId, providerKind, scope, ...(baseURL === undefined ? {} : { baseURL }), models, ...(defaultModelId === undefined ? {} : { defaultModelId }), credential, source, ...(catalogVersion === undefined ? {} : { catalogVersion }) };
}

function readScope(value: unknown): ModelConnectionScope | undefined {
  const scope = asRecord(value);
  if (scope.type === "system") return { type: "system" };
  if (scope.type === "user") {
    const userId = readString(scope, "userId");
    return userId === undefined ? undefined : { type: "user", userId };
  }
  if (scope.type === "project") {
    const projectId = readString(scope, "projectId");
    return projectId === undefined ? undefined : { type: "project", projectId };
  }
  return undefined;
}

function readCredential(value: unknown): ModelConnectionCredential | undefined {
  const credential = asRecord(value);
  if (credential.type === "none") return { type: "none" };
  if (credential.type === "env_ref") {
    const envKey = readString(credential, "envKey");
    return envKey !== undefined && /^[A-Za-z_][A-Za-z0-9_]*$/.test(envKey) ? { type: "env_ref", envKey } : undefined;
  }
  if (credential.type === "secret_ref") {
    const secretRef = readString(credential, "secretRef");
    return secretRef === undefined || !/^[a-z][a-z0-9+.-]*:\/\//i.test(secretRef) ? undefined : { type: "secret_ref", secretRef };
  }
  return undefined;
}

function readModels(value: unknown): Readonly<Record<string, ModelDefinition>> | undefined {
  const models = asRecord(value);
  const entries = Object.entries(models).filter(([id, definition]) => id.length > 0 && typeof definition === "object" && definition !== null && !Array.isArray(definition));
  return entries.length === 0 ? undefined : Object.fromEntries(entries) as Readonly<Record<string, ModelDefinition>>;
}

function readProviderKind(value: unknown): ModelProviderKind | undefined {
  return value === "openai-responses" || value === "openai-chat-completions" || value === "anthropic-messages" || value === "google-generative-ai" || value === "google-vertex" || value === "bedrock-converse" || value === "openai-compatible" || value === "ollama" ? value : undefined;
}

function selectCatalogModels(requested: Readonly<Record<string, ModelDefinition>>, catalog: Readonly<Record<string, ModelDefinition>>): Readonly<Record<string, ModelDefinition>> {
  return Object.fromEntries(Object.keys(requested).flatMap((modelId) => catalog[modelId] === undefined ? [] : [[modelId, catalog[modelId]]]));
}

function requiresBaseURL(kind: ModelProviderKind): boolean {
  return kind === "openai-compatible" || kind === "ollama";
}

function allowsCredentiallessConnection(providerId: string, kind: ModelProviderKind): boolean {
  return kind === "ollama" || providerId === "amazon-bedrock" || providerId === "google-vertex";
}

function asRecord(value: unknown): JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonObject : {};
}

function readString(value: JsonObject, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.trim().length > 0 ? found.trim() : undefined;
}
