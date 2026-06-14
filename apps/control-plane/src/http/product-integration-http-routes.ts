import { createHash } from "node:crypto";
import {
  ProductIntegrationAlreadyExistsError,
  ProductIntegrationNotFoundError,
  ProductIntegrationValidationError,
  ProviderHttpClient,
  providerCredentialResolverFromEnv,
  validateProviderBundle
} from "@crewbeelab/waggle-core";
import type { ContextDefinition, ContextDefinitionsValidationRequest, ContextDefinitionsValidationResponse, CreateProviderAvailabilityRequest, CreateProviderInstallationRequest, PatchProviderAvailabilityRequest, ProductIntegrationManifest, ProviderAvailability, ProviderAvailabilityResponse, ProviderBundle, ProviderBundleRegistryRecord, ProviderBundlesResponse, ProviderContextsResponse, ProviderInstallation, ProviderInstallationsResponse, ProviderToolsResponse } from "@crewbeelab/waggle-protocol";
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
      await syncProviderBundleToolDefinitions(services, bundle);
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
      transport: body.transport,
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
    const verification = await new ProviderHttpClient({ credentialResolver: providerCredentialResolverFromEnv }).verifyInstallation(installation);
    const updated: ProviderInstallation = {
      ...installation,
      status: verification.ok ? "active" : "pending",
      health: { status: verification.status, checkedAt: verification.checkedAt, checks: ["provider_bundle_registered", ...verification.checks], errors: verification.errors, ...(verification.metadata === undefined ? {} : { metadata: verification.metadata }) },
      updatedAt: new Date().toISOString()
    };
    await services.storage.repositories.providerInstallations.upsert(updated);
    return verification.ok ? updated : reply.code(409).send({ error: "provider_installation_verify_failed", installation: updated, verification });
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

  app.post<{ Params: { readonly installationId: string } }>("/waggle/v1/providers/installations/:installationId/deprecate", async (request, reply) => {
    const installation = await services.storage.repositories.providerInstallations.get(request.params.installationId);
    if (installation === undefined) {
      return reply.code(404).send({ error: "provider_installation_not_found", installationId: request.params.installationId });
    }
    const updated: ProviderInstallation = { ...installation, status: "deprecated", health: { ...installation.health, status: "deprecated", deprecatedAt: new Date().toISOString() }, updatedAt: new Date().toISOString() };
    await services.storage.repositories.providerInstallations.upsert(updated);
    return updated;
  });

  app.post("/waggle/v1/provider-availability", async (request, reply) => {
    const body = parseCreateProviderAvailabilityRequest(request.body);
    if (body === undefined) return reply.code(400).send({ error: "invalid_provider_availability_request" });
    const installation = await services.storage.repositories.providerInstallations.get(body.providerInstallationId);
    if (installation === undefined) return reply.code(404).send({ error: "provider_installation_not_found", installationId: body.providerInstallationId });
    if (body.status !== "disabled" && installation.status !== "active") return reply.code(409).send({ error: "provider_installation_not_active", installationId: installation.id, status: installation.status });
    const now = new Date().toISOString();
    const id = providerAvailabilityId(body.providerInstallationId, body.scope);
    const existing = await services.storage.repositories.providerAvailability.get(id);
    const availability: ProviderAvailability = {
      id,
      providerInstallationId: body.providerInstallationId,
      scope: body.scope,
      status: body.status ?? "active",
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      ...(body.allowedProviderFamilies === undefined ? {} : { allowedProviderFamilies: body.allowedProviderFamilies }),
      ...(body.allowedCapabilities === undefined ? {} : { allowedCapabilities: body.allowedCapabilities }),
      ...(body.policyHints === undefined ? {} : { policyHints: body.policyHints })
    };
    await services.storage.repositories.providerAvailability.upsert(availability);
    return reply.code(existing === undefined ? 201 : 200).send(availability);
  });

  app.get("/waggle/v1/provider-availability", async (request): Promise<ProviderAvailabilityResponse> => {
    const url = new URL(request.url, "http://waggle.local");
    const scopeType = url.searchParams.get("scopeType");
    const scopeRef = url.searchParams.get("scopeRef");
    const all = await services.storage.repositories.providerAvailability.list();
    return { providerAvailability: scopeType === null || scopeRef === null ? all : all.filter((availability) => providerAvailabilityScopeRef(availability) === `${scopeType}:${scopeRef}`) };
  });

  app.patch<{ Params: { readonly availabilityId: string } }>("/waggle/v1/provider-availability/:availabilityId", async (request, reply) => {
    const body = parsePatchProviderAvailabilityRequest(request.body);
    if (body === undefined) return reply.code(400).send({ error: "invalid_provider_availability_patch_request" });
    const existing = await services.storage.repositories.providerAvailability.get(request.params.availabilityId);
    if (existing === undefined) return reply.code(404).send({ error: "provider_availability_not_found", availabilityId: request.params.availabilityId });
    if (body.status === "active") {
      const installation = await services.storage.repositories.providerInstallations.get(existing.providerInstallationId);
      if (installation === undefined) return reply.code(404).send({ error: "provider_installation_not_found", installationId: existing.providerInstallationId });
      if (installation.status !== "active") return reply.code(409).send({ error: "provider_installation_not_active", installationId: installation.id, status: installation.status });
    }
    const updated: ProviderAvailability = { ...existing, ...(body.allowedProviderFamilies === undefined ? {} : { allowedProviderFamilies: body.allowedProviderFamilies }), ...(body.allowedCapabilities === undefined ? {} : { allowedCapabilities: body.allowedCapabilities }), ...(body.policyHints === undefined ? {} : { policyHints: body.policyHints }), ...(body.status === undefined ? {} : { status: body.status }), updatedAt: new Date().toISOString() };
    await services.storage.repositories.providerAvailability.upsert(updated);
    return updated;
  });

  app.post<{ Params: { readonly availabilityId: string } }>("/waggle/v1/provider-availability/:availabilityId/disable", async (request, reply) => {
    const existing = await services.storage.repositories.providerAvailability.get(request.params.availabilityId);
    if (existing === undefined) return reply.code(404).send({ error: "provider_availability_not_found", availabilityId: request.params.availabilityId });
    const updated: ProviderAvailability = { ...existing, status: "disabled", updatedAt: new Date().toISOString() };
    await services.storage.repositories.providerAvailability.upsert(updated);
    return updated;
  });

  app.get<{ Params: { readonly providerId: string } }>("/waggle/v1/providers/:providerId/tools", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.providerId);
    if (record === undefined) {
      return reply.code(404).send({ error: "provider_bundle_not_found", providerId: request.params.providerId });
    }
    const bundle = record.manifest.providerBundle;
    const names = new Set(bundle?.capabilities.tools?.map((tool) => tool.name) ?? []);
    const tools = (await services.tools.list()).filter((tool) => names.size === 0 ? tool.providerRef === request.params.providerId : names.has(tool.name));
    return { providerId: request.params.providerId, tools } satisfies ProviderToolsResponse;
  });

  app.get<{ Params: { readonly providerId: string } }>("/waggle/v1/providers/:providerId/contexts", async (request, reply) => {
    const record = await services.productIntegrations.get(request.params.providerId);
    if (record === undefined) {
      return reply.code(404).send({ error: "provider_bundle_not_found", providerId: request.params.providerId });
    }
    return { providerId: request.params.providerId, contexts: record.manifest.providerBundle?.capabilities.contexts ?? productIntegrationContextDefinitions(record.manifest) } satisfies ProviderContextsResponse;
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

async function syncProviderBundleToolDefinitions(services: ControlPlaneServices, bundle: ProviderBundle): Promise<void> {
  for (const tool of bundle.capabilities.tools ?? []) {
    await services.storage.repositories.toolDefinitions.upsert({ ...tool, implementationType: "product_provider" });
  }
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
  const transport = readProviderTransportConfig(value.transport);
  if (providerId === undefined || providerVersion === undefined || externalSystemId === undefined || authRef === undefined || transport === undefined) {
    return undefined;
  }
  const id = readString(value, "id");
  const tenantRef = readString(value, "tenantRef");
  return { providerId, providerVersion, externalSystemId, authRef, transport, ...(id === undefined ? {} : { id }), ...(tenantRef === undefined ? {} : { tenantRef }) };
}

function readProviderTransportConfig(value: unknown): CreateProviderInstallationRequest["transport"] | undefined {
  if (!isRecord(value) || value.protocol !== "http" || !isRecord(value.auth)) return undefined;
  const mode = value.auth.mode;
  const credentialScope = value.auth.credentialScope;
  if (!(mode === "hmac" || mode === "mTLS" || mode === "service_token" || mode === "none")) return undefined;
  if (!(credentialScope === "provider_transport_only" || credentialScope === "product_backend_only")) return undefined;
  const baseUrl = readString(value, "baseUrl");
  const healthPath = readString(value, "healthPath");
  const capabilitiesResolvePath = readString(value, "capabilitiesResolvePath");
  const toolsInvokePath = readString(value, "toolsInvokePath");
  const contextsFetchPath = readString(value, "contextsFetchPath");
  const callbacksDeliverPath = readString(value, "callbacksDeliverPath");
  const confirmationsDescribePath = readString(value, "confirmationsDescribePath");
  const audience = readString(value.auth, "audience");
  return {
    protocol: "http",
    ...(baseUrl === undefined ? {} : { baseUrl }),
    ...(healthPath === undefined ? {} : { healthPath }),
    ...(capabilitiesResolvePath === undefined ? {} : { capabilitiesResolvePath }),
    ...(toolsInvokePath === undefined ? {} : { toolsInvokePath }),
    ...(contextsFetchPath === undefined ? {} : { contextsFetchPath }),
    ...(callbacksDeliverPath === undefined ? {} : { callbacksDeliverPath }),
    ...(confirmationsDescribePath === undefined ? {} : { confirmationsDescribePath }),
    auth: { mode, credentialScope, ...(audience === undefined ? {} : { audience }) }
  };
}

function parseCreateProviderAvailabilityRequest(value: unknown): CreateProviderAvailabilityRequest | undefined {
  if (!isRecord(value)) return undefined;
  const providerInstallationId = readString(value, "providerInstallationId");
  const scope = readProviderAvailabilityScope(value.scope);
  if (providerInstallationId === undefined || scope === undefined) return undefined;
  return { providerInstallationId, scope, ...readProviderAvailabilityPatchFields(value) };
}

function parsePatchProviderAvailabilityRequest(value: unknown): PatchProviderAvailabilityRequest | undefined {
  if (!isRecord(value)) return undefined;
  const patch = readProviderAvailabilityPatchFields(value);
  return Object.keys(patch).length === 0 ? undefined : patch;
}

function readProviderAvailabilityPatchFields(value: Readonly<Record<string, unknown>>): PatchProviderAvailabilityRequest {
  const allowedProviderFamilies = readStringArray(value.allowedProviderFamilies);
  const allowedCapabilities = readStringArray(value.allowedCapabilities);
  const policyHints = isRecord(value.policyHints) ? value.policyHints : undefined;
  const status = value.status === "active" || value.status === "disabled" ? value.status : undefined;
  return { ...(allowedProviderFamilies === undefined ? {} : { allowedProviderFamilies }), ...(allowedCapabilities === undefined ? {} : { allowedCapabilities }), ...(policyHints === undefined ? {} : { policyHints }), ...(status === undefined ? {} : { status }) };
}

function readProviderAvailabilityScope(value: unknown): CreateProviderAvailabilityRequest["scope"] | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type === "project") {
    const projectId = readString(value, "projectId");
    return projectId === undefined ? undefined : { type: "project", projectId };
  }
  if (value.type === "actor") {
    const actorRef = readString(value, "actorRef");
    return actorRef === undefined ? undefined : { type: "actor", actorRef };
  }
  if (value.type === "tenant") {
    const tenantRef = readString(value, "tenantRef");
    return tenantRef === undefined ? undefined : { type: "tenant", tenantRef };
  }
  if (value.type === "external_system") {
    const externalSystemId = readString(value, "externalSystemId");
    return externalSystemId === undefined ? undefined : { type: "external_system", externalSystemId };
  }
  return undefined;
}

function providerInstallationId(providerId: string, externalSystemId: string, tenantRef: string | undefined): string {
  return `pinst_${safeId(providerId)}_${safeId(externalSystemId)}${tenantRef === undefined ? "" : `_${safeId(tenantRef)}`}`;
}

function providerAvailabilityId(providerInstallationId: string, scope: CreateProviderAvailabilityRequest["scope"]): string {
  return `pav_${createHash("sha256").update(`${providerInstallationId}:${providerAvailabilityScopeRef({ scope })}`).digest("hex").slice(0, 24)}`;
}

function providerAvailabilityScopeRef(availability: Pick<ProviderAvailability, "scope">): string {
  if (availability.scope.type === "project") return `project:${availability.scope.projectId}`;
  if (availability.scope.type === "actor") return `actor:${availability.scope.actorRef}`;
  if (availability.scope.type === "tenant") return `tenant:${availability.scope.tenantRef}`;
  return `external_system:${availability.scope.externalSystemId}`;
}

function providerBundleToProductIntegrationManifest(bundle: ProviderBundle): ProductIntegrationManifest {
  const baseUrl = bundle.transport.baseUrl;
  const toolCapabilityNames = bundle.capabilities.tools?.map((tool) => tool.name) ?? [];
  const contextCapabilityKeys = bundle.capabilities.contexts?.map((context) => context.key) ?? [];
  return {
    productId: bundle.providerId,
    displayName: bundle.displayName,
    version: bundle.version,
    toolProvider: {
      protocol: "http",
      ...(baseUrl === undefined ? {} : { baseUrl }),
      auth: bundle.transport.auth.mode,
      allowedToolNamespaces: toolCapabilityNames,
      timeoutMs: 5000,
      retryPolicy: { maxAttempts: 3 },
      redactionPolicy: `${bundle.providerId}.default`
    },
    callback: {
      protocol: baseUrl === undefined || (bundle.capabilities.callbacks?.length ?? 0) === 0 ? "none" : "webhook",
      ...(baseUrl === undefined ? {} : { url: `${baseUrl.replace(/\/$/, "")}${bundle.transport.callbacksDeliverPath ?? "/waggle-provider/v1/callbacks/deliver"}` }),
      auth: bundle.transport.auth.mode === "hmac" || bundle.transport.auth.mode === "mTLS" ? bundle.transport.auth.mode : "none",
      ...(bundle.capabilities.callbacks === undefined ? {} : { eventTypes: bundle.capabilities.callbacks.map((callback) => callback.eventType) })
    },
    contextProvider: {
      ...(baseUrl === undefined ? {} : { endpoint: `${baseUrl.replace(/\/$/, "")}${bundle.transport.contextsFetchPath ?? "/waggle-provider/v1/contexts/fetch"}` }),
      acceptedContextKeys: contextCapabilityKeys,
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
    schemaVersion: "waggle.provider-bundle.v0.2",
    providerId: manifest.productId,
    version: manifest.version ?? "0.0.0",
    displayName: manifest.displayName,
    transport: { protocol: "http", ...(manifest.toolProvider.baseUrl === undefined ? {} : { baseUrl: manifest.toolProvider.baseUrl }), auth: { mode: manifest.toolProvider.auth, credentialScope: "provider_transport_only" } },
    capabilities: {
      tools: [],
      contexts: productIntegrationContextDefinitions(manifest),
      callbacks: manifest.callback.protocol === "none" ? [] : (manifest.callback.eventTypes ?? []).map((eventType) => ({ eventType, schemaRef: `${eventType}.schema` })),
      confirmations: []
    },
    compatibility: { waggleProtocol: "waggle.v1", providerSchema: "waggle.provider-bundle.v0.2" },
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

function readString(value: Record<string, unknown>, key: string): string | undefined {
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function readStringArray(value: unknown): readonly string[] | undefined {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string" && entry.length > 0) ? value : undefined;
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
