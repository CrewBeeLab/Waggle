import {
  ProductIntegrationAlreadyExistsError,
  ProductIntegrationNotFoundError,
  ProductIntegrationValidationError,
  validateProviderBundle
} from "@crewbeelab/waggle-core";
import type { ContextDefinition, ContextDefinitionsValidationRequest, ContextDefinitionsValidationResponse, CreateProviderInstallationRequest, ProductIntegrationManifest, ProviderBundle, ProviderBundleRegistryRecord, ProviderBundlesResponse, ProviderContextsResponse, ProviderInstallation, ProviderInstallationsResponse, ProviderToolsResponse } from "@crewbeelab/waggle-protocol";
import type { FastifyInstance, FastifyReply } from "fastify";
import {
  parseDisableProductIntegrationBody,
  parseProductIntegrationManifestBody,
  parseProductIntegrationPatchBody
} from "../request-parsers.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterProductIntegrationHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

interface ProductIntegrationParams {
  readonly productId: string;
}

export function registerProductIntegrationHttpRoutes({ app, services }: RegisterProductIntegrationHttpRoutesInput): void {
  app.post("/waggle/v1/providers/bundles", async (request, reply) => {
    const bundle = parseProviderBundleBody(request.body);
    if (bundle === undefined) {
      return reply.code(400).send({ error: "invalid_provider_bundle_request" });
    }
    const bundleErrors = validateProviderBundle(bundle);
    if (bundleErrors.length > 0) {
      return reply.code(400).send({ error: "invalid_provider_bundle", errors: bundleErrors });
    }

    try {
      const record = await services.productIntegrations.register({ manifest: providerBundleToProductIntegrationManifest(bundle) });
      return reply.code(201).send(providerBundleRegistryView(record));
    } catch (error) {
      return sendProviderBundleError(error, reply);
    }
  });

  app.get("/waggle/v1/providers/bundles", async (): Promise<ProviderBundlesResponse> => ({
    providerBundles: (await services.productIntegrations.list()).map(providerBundleRegistryView)
  }));

  app.get<{ Params: { readonly providerId: string } }>("/waggle/v1/providers/bundles/:providerId", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.providerId);
    if (record === undefined) {
      return reply.code(404).send({ error: "provider_bundle_not_found", providerId: request.params.providerId });
    }
    return providerBundleRegistryView(record);
  });

  app.post("/waggle/v1/providers/installations", async (request, reply) => {
    const body = parseCreateProviderInstallationRequest(request.body);
    if (body === undefined) {
      return reply.code(400).send({ error: "invalid_provider_installation_request" });
    }
    const bundle = await services.productIntegrations.get(body.providerId);
    if (bundle === undefined) {
      return reply.code(404).send({ error: "provider_bundle_not_found", providerId: body.providerId });
    }
    const now = new Date().toISOString();
    const id = body.id ?? providerInstallationId(body.providerId, body.externalSystemId, body.tenantRef);
    const existing = await services.storage.repositories.providerInstallations.get(id);
    const installation: ProviderInstallation = {
      id,
      providerId: body.providerId,
      providerVersion: body.providerVersion,
      externalSystemId: body.externalSystemId,
      status: existing?.status ?? "pending",
      authRef: body.authRef,
      endpoints: body.endpoints,
      health: existing?.health ?? { status: "not_verified" },
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      ...(body.tenantRef === undefined ? {} : { tenantRef: body.tenantRef })
    };
    await services.storage.repositories.providerInstallations.upsert(installation);
    return reply.code(existing === undefined ? 201 : 200).send(installation);
  });

  app.get("/waggle/v1/providers/installations", async (): Promise<ProviderInstallationsResponse> => ({
    providerInstallations: await services.storage.repositories.providerInstallations.list()
  }));

  app.get<{ Params: { readonly installationId: string } }>("/waggle/v1/providers/installations/:installationId", async (request, reply) => {
    const installation = await services.storage.repositories.providerInstallations.get(request.params.installationId);
    if (installation === undefined) {
      return reply.code(404).send({ error: "provider_installation_not_found", installationId: request.params.installationId });
    }
    return installation;
  });

  app.post<{ Params: { readonly installationId: string } }>("/waggle/v1/providers/installations/:installationId/verify", async (request, reply) => {
    const installation = await services.storage.repositories.providerInstallations.get(request.params.installationId);
    if (installation === undefined) {
      return reply.code(404).send({ error: "provider_installation_not_found", installationId: request.params.installationId });
    }
    const bundle = await services.productIntegrations.get(installation.providerId);
    if (bundle === undefined) {
      return reply.code(404).send({ error: "provider_bundle_not_found", providerId: installation.providerId });
    }
    const updated: ProviderInstallation = {
      ...installation,
      status: "active",
      health: { status: "healthy", checkedAt: new Date().toISOString(), checks: ["provider_bundle_registered", "transport_metadata_present"] },
      updatedAt: new Date().toISOString()
    };
    await services.storage.repositories.providerInstallations.upsert(updated);
    return updated;
  });

  app.post<{ Params: { readonly installationId: string } }>("/waggle/v1/providers/installations/:installationId/suspend", async (request, reply) => {
    const installation = await services.storage.repositories.providerInstallations.get(request.params.installationId);
    if (installation === undefined) {
      return reply.code(404).send({ error: "provider_installation_not_found", installationId: request.params.installationId });
    }
    const updated: ProviderInstallation = {
      ...installation,
      status: "suspended",
      health: { ...installation.health, status: "suspended", suspendedAt: new Date().toISOString() },
      updatedAt: new Date().toISOString()
    };
    await services.storage.repositories.providerInstallations.upsert(updated);
    return updated;
  });

  app.get<{ Params: { readonly providerId: string } }>("/waggle/v1/providers/:providerId/tools", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.providerId);
    if (record === undefined) {
      return reply.code(404).send({ error: "provider_bundle_not_found", providerId: request.params.providerId });
    }
    const tools = (await services.tools.list())
      .filter((tool) => record.manifest.toolProvider.allowedToolNamespaces.some((namespace) => tool.name.startsWith(namespace.endsWith(".*") ? namespace.slice(0, -1) : namespace)));
    return { providerId: request.params.providerId, tools } satisfies ProviderToolsResponse;
  });

  app.get<{ Params: { readonly providerId: string } }>("/waggle/v1/providers/:providerId/contexts", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.providerId);
    if (record === undefined) {
      return reply.code(404).send({ error: "provider_bundle_not_found", providerId: request.params.providerId });
    }
    return { providerId: request.params.providerId, contexts: productIntegrationContextDefinitions(record.manifest) } satisfies ProviderContextsResponse;
  });

  app.post("/waggle/v1/contexts/validate", async (request, reply) => {
    const body = parseContextDefinitionsValidationRequest(request.body);
    if (body === undefined) {
      return reply.code(400).send({ ok: false, errors: ["contexts must be an array"] } satisfies ContextDefinitionsValidationResponse);
    }
    const contexts = body.contexts;
    const errors = contexts.flatMap((context, index) => validateContextDefinition(context).map((error) => `contexts[${index}]: ${error}`));
    return reply.code(errors.length === 0 ? 200 : 400).send({ ok: errors.length === 0, errors } satisfies ContextDefinitionsValidationResponse);
  });

  app.post("/waggle/v1/product-integrations", async (request, reply) => {
    const manifest = parseProductIntegrationManifestBody(request.body);
    if (manifest === undefined) {
      return reply.code(400).send({ error: "invalid_product_integration_request" });
    }

    try {
      const record = await services.productIntegrations.register({ manifest });
      return reply.code(201).send(record);
    } catch (error) {
      return sendProductIntegrationError(error, reply);
    }
  });

  app.get("/waggle/v1/product-integrations", async () => ({
    productIntegrations: await services.productIntegrations.list()
  }));

  app.get<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.productId);
    if (record === undefined) {
      return reply.code(404).send({ error: "product_integration_not_found", productId: request.params.productId });
    }
    return record;
  });

  app.patch<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId", async (request, reply) => {
    const patch = parseProductIntegrationPatchBody(request.body);
    if (patch === undefined) {
      return reply.code(400).send({ error: "invalid_product_integration_patch" });
    }

    try {
      return await services.productIntegrations.update({ productId: request.params.productId, patch });
    } catch (error) {
      return sendProductIntegrationError(error, reply);
    }
  });

  app.post<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId/verify", async (request, reply) => {
    try {
      const record = await services.productIntegrations.verify(request.params.productId);
      return { productIntegration: record, verification: record.verification };
    } catch (error) {
      return sendProductIntegrationError(error, reply);
    }
  });

  app.get<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId/tools", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.productId);
    if (record === undefined) {
      return reply.code(404).send({ error: "product_integration_not_found", productId: request.params.productId });
    }
    const tools = (await services.tools.list())
      .filter((tool) => record.manifest.toolProvider.allowedToolNamespaces.some((namespace) => tool.name.startsWith(namespace.endsWith(".*") ? namespace.slice(0, -1) : namespace)));
    return { tools };
  });

  app.post<{ Params: ProductIntegrationParams }>("/waggle/v1/product-integrations/:productId/disable", async (request, reply) => {
    const body = parseDisableProductIntegrationBody(request.body);
    try {
      return await services.productIntegrations.disable({ productId: request.params.productId, ...body });
    } catch (error) {
      return sendProductIntegrationError(error, reply);
    }
  });
}

function parseProviderBundleBody(value: unknown): ProviderBundle | undefined {
  return isRecord(value) ? value as unknown as ProviderBundle : undefined;
}

function parseContextDefinitionsValidationRequest(value: unknown): ContextDefinitionsValidationRequest | undefined {
  if (!isRecord(value) || !Array.isArray(value.contexts)) {
    return undefined;
  }
  return { contexts: value.contexts as unknown as readonly ContextDefinition[] };
}

function parseCreateProviderInstallationRequest(value: unknown): CreateProviderInstallationRequest | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const providerId = readString(value, "providerId");
  const providerVersion = readString(value, "providerVersion");
  const externalSystemId = readString(value, "externalSystemId");
  const authRef = readString(value, "authRef");
  const endpoints = isStringRecord(value.endpoints) ? value.endpoints : undefined;
  if (providerId === undefined || providerVersion === undefined || externalSystemId === undefined || authRef === undefined || endpoints === undefined) {
    return undefined;
  }
  const id = readString(value, "id");
  const tenantRef = readString(value, "tenantRef");
  return { providerId, providerVersion, externalSystemId, authRef, endpoints, ...(id === undefined ? {} : { id }), ...(tenantRef === undefined ? {} : { tenantRef }) };
}

function providerInstallationId(providerId: string, externalSystemId: string, tenantRef: string | undefined): string {
  return `pinst_${safeId(providerId)}_${safeId(externalSystemId)}${tenantRef === undefined ? "" : `_${safeId(tenantRef)}`}`;
}

function providerBundleToProductIntegrationManifest(bundle: ProviderBundle): ProductIntegrationManifest {
  const toolProviderUrl = bundle.endpoints?.toolProviderUrl;
  const callbackUrl = bundle.endpoints?.callbackUrl;
  const toolProviders = bundle.capabilities.toolProviders ?? [`${bundle.providerId}.*`];
  const contextProviders = bundle.capabilities.contextProviders ?? [`${bundle.providerId}.context.default`];
  return {
    productId: bundle.providerId,
    displayName: bundle.displayName,
    version: bundle.version,
    toolProvider: {
      protocol: "http",
      ...(toolProviderUrl === undefined ? {} : { baseUrl: toolProviderUrl }),
      auth: bundle.auth.mode,
      allowedToolNamespaces: toolProviders,
      timeoutMs: 5000,
      retryPolicy: { maxAttempts: 3 },
      redactionPolicy: `${bundle.providerId}.default`
    },
    callback: {
      protocol: callbackUrl === undefined ? "none" : "webhook",
      ...(callbackUrl === undefined ? {} : { url: callbackUrl }),
      auth: bundle.auth.mode === "hmac" || bundle.auth.mode === "mTLS" ? bundle.auth.mode : "none",
      ...(bundle.capabilities.callbackProviders?.length === 0 ? { eventTypes: [] } : {})
    },
    contextProvider: {
      ...(bundle.endpoints?.contextProviderUrl === undefined ? {} : { endpoint: bundle.endpoints.contextProviderUrl }),
      acceptedContextKeys: contextProviders,
      maxContextBytes: 65_536,
      redactionPolicy: `${bundle.providerId}.default`
    },
    confirmationBridge: {
      type: "product_owned",
      requiredForEffects: ["write", "destructive", "directBusinessWrite"]
    },
    dataBoundary: {
      businessDatabaseOwner: "product_backend",
      finalBusinessWriteOwner: "product_backend",
      productCredentialVisibility: "tool_proxy_only",
      waggleMayStoreBusinessObjects: false,
      waggleMayStoreSummaries: true,
      waggleMayStoreTracePayloads: "redacted",
      piiPolicy: "product_owned"
    },
    providerBundle: bundle
  };
}

function providerBundleRegistryView(record: { readonly productId: string; readonly manifest: ProductIntegrationManifest; readonly status: ProviderBundleRegistryRecord["status"]; readonly registryVersion: number; readonly verification: ProviderBundleRegistryRecord["verification"]; readonly createdAt: string; readonly updatedAt: string }): ProviderBundleRegistryRecord {
  const bundle = record.manifest.providerBundle ?? productIntegrationToProviderBundle(record.manifest);
  return {
    kind: "ProviderBundleRegistryRecord",
    providerId: bundle.providerId,
    bundle,
    status: record.status,
    registryVersion: record.registryVersion,
    verification: record.verification,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

function productIntegrationToProviderBundle(manifest: ProductIntegrationManifest): ProviderBundle {
  return {
    schemaVersion: "waggle.provider-bundle.compat.v0.1",
    providerId: manifest.productId,
    version: manifest.version ?? "0.0.0",
    displayName: manifest.displayName,
    auth: { mode: manifest.toolProvider.auth, credentialScope: "provider_transport_only" },
    capabilities: {
      toolProviders: manifest.toolProvider.allowedToolNamespaces,
      contextProviders: manifest.contextProvider.acceptedContextKeys,
      callbackProviders: manifest.callback.protocol === "none" ? [] : [manifest.productId],
      confirmationBridges: [manifest.confirmationBridge.type]
    },
    endpoints: {
      ...(manifest.toolProvider.baseUrl === undefined ? {} : { toolProviderUrl: manifest.toolProvider.baseUrl }),
      ...(manifest.contextProvider.endpoint === undefined ? {} : { contextProviderUrl: manifest.contextProvider.endpoint }),
      ...(manifest.callback.url === undefined ? {} : { callbackUrl: manifest.callback.url })
    },
    riskDefaults: { read: "allow", propose: "allow", write: "product_confirmation_required", destructive: "deny" }
  };
}

function productIntegrationContextDefinitions(manifest: ProductIntegrationManifest): readonly ContextDefinition[] {
  return manifest.contextProvider.acceptedContextKeys.map((key) => ({
    key,
    providerRef: manifest.productId,
    description: `Controlled context projection ${key}`,
    type: "snapshot",
    outputSchemaRef: `${key}.schema`,
    maxBytes: manifest.contextProvider.maxContextBytes,
    freshness: "run_start",
    redactionPolicyRef: manifest.contextProvider.redactionPolicy,
    evidencePolicy: "store_ref_hash"
  }));
}

function validateContextDefinition(value: unknown): readonly string[] {
  const record = isRecord(value) ? value : undefined;
  const errors: string[] = [];
  for (const key of ["key", "providerRef", "description", "outputSchemaRef", "redactionPolicyRef"] as const) {
    if (typeof record?.[key] !== "string" || record[key].length === 0) errors.push(`${key} must be a non-empty string`);
  }
  if (!["snapshot", "summary", "refs", "controlled_search", "range"].includes(String(record?.type))) errors.push("type must be snapshot, summary, refs, controlled_search, or range");
  if (!["run_start", "on_demand", "session_start", "cached"].includes(String(record?.freshness))) errors.push("freshness must be run_start, on_demand, session_start, or cached");
  if (!["store_snapshot", "store_ref_hash", "store_summary_only", "none"].includes(String(record?.evidencePolicy))) errors.push("evidencePolicy must be store_snapshot, store_ref_hash, store_summary_only, or none");
  return errors;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === "string" && entry.length > 0);
}

function readString(value: Record<string, unknown>, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function safeId(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]+/g, "_").slice(0, 96);
}

function sendProviderBundleError(error: unknown, reply: FastifyReply): unknown {
  if (error instanceof ProductIntegrationValidationError) {
    return reply.code(400).send({ error: "invalid_provider_bundle", errors: error.errors });
  }
  if (error instanceof ProductIntegrationAlreadyExistsError) {
    return reply.code(409).send({ error: "provider_bundle_already_exists", providerId: error.productId });
  }
  if (error instanceof ProductIntegrationNotFoundError) {
    return reply.code(404).send({ error: "provider_bundle_not_found", providerId: error.productId });
  }
  throw error;
}

function sendProductIntegrationError(error: unknown, reply: FastifyReply): unknown {
  if (error instanceof ProductIntegrationValidationError) {
    return reply.code(400).send({ error: "invalid_product_integration", errors: error.errors });
  }
  if (error instanceof ProductIntegrationAlreadyExistsError) {
    return reply.code(409).send({ error: "product_integration_already_exists", productId: error.productId });
  }
  if (error instanceof ProductIntegrationNotFoundError) {
    return reply.code(404).send({ error: "product_integration_not_found", productId: error.productId });
  }
  throw error;
}
