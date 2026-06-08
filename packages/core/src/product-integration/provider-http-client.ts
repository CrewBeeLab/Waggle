import { createHmac } from "node:crypto";
import type { AgentPackageProviderRequirement, CallbackDeliverOutput, CallbackDeliverPayload, ConfirmationDescribeOutput, ConfirmationDescribePayload, ContextFetchOutput, ContextFetchPayload, ProviderAuthMode, ProviderCapabilityResolveOutput, ProviderCapabilityResolvePayload, ProviderInstallation, ProviderRequestEnvelope, ProviderResponseEnvelope, ToolInvokeOutput, ToolInvokePayload } from "@crewbeelab/waggle-protocol";

export interface ProviderHttpVerificationResult {
  readonly ok: boolean;
  readonly status: "healthy" | "degraded" | "critical";
  readonly checkedAt: string;
  readonly checks: readonly string[];
  readonly errors: readonly string[];
  readonly metadata?: Record<string, unknown>;
}

export interface ProviderHttpClientOptions {
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => string;
  readonly timeoutMs?: number;
  readonly credentialResolver?: ProviderCredentialResolver;
}

export type ProviderTransportCredential =
  | { readonly mode: "none" }
  | { readonly mode: "service_token"; readonly token: string }
  | { readonly mode: "hmac"; readonly secret: string }
  | { readonly mode: "mTLS"; readonly certificateRef?: string; readonly clientCertificateFingerprint?: string };

export type ProviderCredentialResolver = (input: { readonly installation: ProviderInstallation; readonly authRef: string; readonly mode: ProviderAuthMode }) => ProviderTransportCredential | undefined | Promise<ProviderTransportCredential | undefined>;

export function providerCredentialResolverFromEnv(input: { readonly authRef: string; readonly mode: ProviderAuthMode }): ProviderTransportCredential | undefined {
  const value = envCredentialValue(input.authRef);
  if (input.mode === "none") return { mode: "none" };
  if (value === undefined) return undefined;
  if (input.mode === "service_token") return { mode: "service_token", token: value };
  if (input.mode === "hmac") return { mode: "hmac", secret: value };
  if (input.mode === "mTLS") return { mode: "mTLS", certificateRef: value };
  return undefined;
}

export class ProviderHttpClient {
  readonly #fetch: typeof globalThis.fetch;
  readonly #now: () => string;
  readonly #timeoutMs: number;
  readonly #credentialResolver: ProviderCredentialResolver | undefined;

  constructor(options: ProviderHttpClientOptions = {}) {
    if (options.fetch === undefined && globalThis.fetch === undefined) throw new Error("provider_http_fetch_unavailable");
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#now = options.now ?? (() => new Date().toISOString());
    this.#timeoutMs = options.timeoutMs ?? 5_000;
    this.#credentialResolver = options.credentialResolver;
  }

  async verifyInstallation(installation: ProviderInstallation): Promise<ProviderHttpVerificationResult> {
    const checkedAt = this.#now();
    const endpoint = providerEndpoint(installation, installation.transport.healthPath ?? "/health");
    if (endpoint === undefined) return { ok: false, status: "critical", checkedAt, checks: [], errors: ["provider_transport_base_url_missing_or_invalid"] };
    if (installation.transport.auth.mode !== "none" && installation.transport.auth.credentialScope !== "provider_transport_only") return { ok: false, status: "critical", checkedAt, checks: ["provider_transport_metadata_present"], errors: ["provider_transport_credential_scope_invalid"] };
    const auth = await this.#authHeaders(installation, "GET", endpoint, "");
    if (auth === undefined) return { ok: false, status: "critical", checkedAt, checks: ["provider_transport_metadata_present"], errors: ["provider_transport_credential_unresolved"] };

    try {
      const response = await this.#fetchWithTimeout(endpoint, { method: "GET", headers: { accept: "application/json", ...auth.headers } });
      const body = await readJson(response);
      if (!response.ok) return { ok: false, status: "critical", checkedAt, checks: ["provider_transport_metadata_present", ...auth.checks], errors: [`provider_health_http_${response.status}`], ...(body === undefined ? {} : { metadata: { body } }) };
      return { ok: true, status: "healthy", checkedAt, checks: ["provider_transport_metadata_present", ...auth.checks, "provider_health_http_ok"], errors: [], ...(body === undefined ? {} : { metadata: { body } }) };
    } catch (error) {
      return { ok: false, status: "critical", checkedAt, checks: ["provider_transport_metadata_present", ...auth.checks], errors: [error instanceof Error ? error.message : "provider_health_probe_failed"] };
    }
  }

  async resolveCapabilities(input: { readonly installation: ProviderInstallation; readonly payload: ProviderCapabilityResolvePayload; readonly requirement: AgentPackageProviderRequirement }): Promise<ProviderCapabilityResolveOutput | undefined> {
    if (input.installation.transport.capabilitiesResolvePath === undefined) return undefined;
    const response = await this.#postEnvelope<ProviderCapabilityResolvePayload, ProviderCapabilityResolveOutput>(input.installation, input.installation.transport.capabilitiesResolvePath, `preq_${input.payload.run.runId}_${input.installation.id}`, input.payload, { projectId: input.payload.project.projectId, ...(input.payload.session?.sessionId === undefined ? {} : { sessionId: input.payload.session.sessionId }), runId: input.payload.run.runId, agentPackageId: input.payload.run.agentPackageId, actorRef: input.payload.run.actorRef }, `capabilities.resolve:${input.payload.run.runId}:${input.installation.id}`);
    return response?.status === "ok" || response?.status === "degraded" ? response.output : undefined;
  }

  async fetchContext(input: { readonly installation: ProviderInstallation; readonly projectId: string; readonly sessionId?: string; readonly runId: string; readonly agentPackageId: string; readonly actorRef: string; readonly payload: ContextFetchPayload }): Promise<ProviderResponseEnvelope<ContextFetchOutput> | undefined> {
    if (input.installation.transport.contextsFetchPath === undefined) return undefined;
    return this.#postEnvelope(input.installation, input.installation.transport.contextsFetchPath, `ctx_${input.payload.contextFetchId}`, input.payload, input, `contexts.fetch:${input.runId}:${input.payload.contextKey}`);
  }

  async invokeTool(input: { readonly installation: ProviderInstallation; readonly projectId: string; readonly sessionId?: string; readonly runId: string; readonly agentPackageId: string; readonly actorRef: string; readonly runProviderSurfaceId: string; readonly runPermissionBoundaryId: string; readonly payload: ToolInvokePayload; readonly idempotencyKey?: string }): Promise<ProviderResponseEnvelope<ToolInvokeOutput> | undefined> {
    if (input.installation.transport.toolsInvokePath === undefined) return undefined;
    return this.#postEnvelope(input.installation, input.installation.transport.toolsInvokePath, `tool_${input.payload.toolCallId}`, input.payload, input, input.idempotencyKey ?? `tools.invoke:${input.runId}:${input.payload.toolCallId}`);
  }

  async deliverCallback(input: { readonly installation: ProviderInstallation; readonly projectId: string; readonly sessionId?: string; readonly runId: string; readonly agentPackageId?: string; readonly actorRef?: string; readonly payload: CallbackDeliverPayload }): Promise<ProviderResponseEnvelope<CallbackDeliverOutput> | undefined> {
    if (input.installation.transport.callbacksDeliverPath === undefined) return undefined;
    return this.#postEnvelope(input.installation, input.installation.transport.callbacksDeliverPath, `cb_${input.payload.eventId}`, input.payload, input, input.payload.idempotencyKey);
  }

  async describeConfirmation(input: { readonly installation: ProviderInstallation; readonly projectId: string; readonly sessionId?: string; readonly runId: string; readonly agentPackageId?: string; readonly actorRef?: string; readonly payload: ConfirmationDescribePayload }): Promise<ProviderResponseEnvelope<ConfirmationDescribeOutput> | undefined> {
    if (input.installation.transport.confirmationsDescribePath === undefined) return undefined;
    return this.#postEnvelope(input.installation, input.installation.transport.confirmationsDescribePath, `conf_${input.payload.proposalId}`, input.payload, input, `confirmations.describe:${input.runId}:${input.payload.proposalId}`);
  }

  async #postEnvelope<TPayload, TOutput>(installation: ProviderInstallation, routePath: string, requestId: string, payload: TPayload, runRef: { readonly projectId: string; readonly sessionId?: string; readonly runId?: string; readonly agentPackageId?: string; readonly actorRef?: string; readonly runProviderSurfaceId?: string; readonly runPermissionBoundaryId?: string }, idempotencyKey: string): Promise<ProviderResponseEnvelope<TOutput> | undefined> {
    const endpoint = providerEndpoint(installation, routePath);
    if (endpoint === undefined) return undefined;
    const envelope: ProviderRequestEnvelope<TPayload> = {
      requestId,
      providerId: installation.providerId,
      providerInstallationId: installation.id,
      runRef: {
        projectId: runRef.projectId,
        ...(runRef.sessionId === undefined ? {} : { sessionId: runRef.sessionId }),
        ...(runRef.runId === undefined ? {} : { runId: runRef.runId }),
        ...(runRef.agentPackageId === undefined ? {} : { agentPackageId: runRef.agentPackageId }),
        ...(runRef.actorRef === undefined ? {} : { actorRef: runRef.actorRef }),
        ...(runRef.runProviderSurfaceId === undefined ? {} : { runProviderSurfaceId: runRef.runProviderSurfaceId }),
        ...(runRef.runPermissionBoundaryId === undefined ? {} : { runPermissionBoundaryId: runRef.runPermissionBoundaryId })
      },
      idempotencyKey,
      sentAt: this.#now(),
      protocolVersion: "waggle.provider.v0.2",
      payload,
      signature: { mode: installation.transport.auth.mode }
    };
    const body = JSON.stringify(envelope);
    const auth = await this.#authHeaders(installation, "POST", endpoint, body);
    if (auth === undefined) return undefined;
    const response = await this.#fetchWithTimeout(endpoint, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", ...auth.headers }, body });
    if (!response.ok) return undefined;
    return await readJson(response) as ProviderResponseEnvelope<TOutput> | undefined;
  }

  async #authHeaders(installation: ProviderInstallation, method: "GET" | "POST", endpoint: string, body: string): Promise<{ readonly headers: Record<string, string>; readonly checks: readonly string[] } | undefined> {
    const mode = installation.transport.auth.mode;
    if (mode === "none") return { headers: {}, checks: ["provider_transport_auth_none"] };
    if (installation.transport.auth.credentialScope !== "provider_transport_only") return undefined;
    const credential = await this.#credentialResolver?.({ installation, authRef: installation.authRef, mode });
    if (credential === undefined || credential.mode !== mode) return undefined;
    if (credential.mode === "service_token") {
      if (credential.token.length === 0) return undefined;
      return { headers: { authorization: `Bearer ${credential.token}` }, checks: ["provider_transport_service_token_resolved"] };
    }
    if (credential.mode === "hmac") {
      if (credential.secret.length === 0) return undefined;
      const timestamp = this.#now();
      const target = requestTarget(endpoint);
      const signature = createHmac("sha256", credential.secret).update(`${timestamp}.${method}.${target}.${body}`).digest("hex");
      return { headers: { "x-waggle-timestamp": timestamp, "x-waggle-signature": `sha256=${signature}` }, checks: ["provider_transport_hmac_resolved"] };
    }
    if (credential.mode === "mTLS") {
      if (credential.certificateRef === undefined && credential.clientCertificateFingerprint === undefined) return undefined;
      return { headers: {}, checks: ["provider_transport_mtls_credential_resolved"] };
    }
    return undefined;
  }

  async #fetchWithTimeout(input: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.#timeoutMs);
    try {
      return await this.#fetch(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  }
}

function requestTarget(endpoint: string): string {
  try {
    const url = new URL(endpoint);
    return `${url.pathname}${url.search}`;
  } catch {
    return endpoint;
  }
}

function envCredentialValue(authRef: string): string | undefined {
  const envName = authRef.startsWith("env://") ? authRef.slice("env://".length) : authRef.startsWith("secret://env/") ? authRef.slice("secret://env/".length) : undefined;
  if (envName === undefined || !/^[A-Z0-9_]+$/i.test(envName)) return undefined;
  const value = process.env[envName];
  return value === undefined || value.length === 0 ? undefined : value;
}

function providerEndpoint(installation: ProviderInstallation, routePath: string): string | undefined {
  if (installation.transport.protocol !== "http" || installation.transport.baseUrl === undefined) return undefined;
  if (/^https?:\/\//i.test(routePath)) return undefined;
  try {
    const baseUrl = new URL(installation.transport.baseUrl);
    if (baseUrl.username.length > 0 || baseUrl.password.length > 0) return undefined;
    if (Array.from(baseUrl.searchParams.keys()).some((key) => /api[_-]?key|token|secret|authorization/i.test(key))) return undefined;
    return new URL(routePath.startsWith("/") ? routePath : `/${routePath}`, `${baseUrl.origin}${baseUrl.pathname.replace(/\/$/, "")}/`).toString();
  } catch {
    return undefined;
  }
}

async function readJson(response: Response): Promise<unknown | undefined> {
  const text = await response.text();
  if (text.length === 0) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
