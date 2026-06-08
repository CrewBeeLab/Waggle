import { createHmac } from "node:crypto";
import type { JsonObject, ProductIntegrationManifest } from "@crewbeelab/waggle-protocol";
import { ProviderHttpClient, providerCredentialResolverFromEnv } from "../product-integration/provider-http-client.js";
import type { CallbackDeliveryRecord, OutboxEventRecord, WaggleRepositories } from "../storage/repositories.js";

const callbackHeaderNames = {
  deliveryId: "x-waggle-delivery-id",
  eventId: "x-waggle-event-id",
  eventType: "x-waggle-event-type",
  idempotencyKey: "x-waggle-idempotency-key",
  timestamp: "x-waggle-timestamp",
  signature: "x-waggle-signature"
} as const;

const callbackSignaturePrefix = "sha256=";

export interface DurableCallbackInput {
  readonly aggregateType: OutboxEventRecord["aggregateType"];
  readonly aggregateId: string;
  readonly productId: string;
  readonly runId?: string;
  readonly eventType: string;
  readonly payload: JsonObject;
  readonly now: string;
}

export async function scheduleDurableCallbackEvent(repositories: Pick<WaggleRepositories, "productIntegrations" | "outboxEvents" | "callbackDeliveries" | "runProviderSurfaces">, input: DurableCallbackInput): Promise<{ readonly outbox: OutboxEventRecord; readonly callback?: CallbackDeliveryRecord }> {
  const outboxId = `outbox_${input.aggregateType}_${input.aggregateId}_${safeId(input.eventType)}`;
  const outbox: OutboxEventRecord = {
    id: outboxId,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    eventType: input.eventType,
    payload: input.payload,
    status: "pending",
    availableAt: input.now,
    attempts: 0,
    createdAt: input.now,
    updatedAt: input.now
  };
  await repositories.outboxEvents.upsert(outbox);

  const integration = await repositories.productIntegrations.get(input.productId);
  const callback = integration === undefined ? undefined : createCallbackDelivery(integration.manifest, outbox, input);
  if (callback !== undefined) {
    await repositories.callbackDeliveries.upsert(callback);
  }
  const providerCallbacks = input.runId === undefined ? [] : providerCallbackDeliveries(await repositories.runProviderSurfaces.list(), outbox, input);
  for (const providerCallback of providerCallbacks) await repositories.callbackDeliveries.upsert(providerCallback);
  const firstCallback = callback ?? providerCallbacks[0];
  return firstCallback === undefined ? { outbox } : { outbox, callback: firstCallback };
}

export interface CallbackDeliveryServiceOptions {
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => string;
  readonly hmacSecret?: string | ((input: CallbackSigningInput) => string | undefined | Promise<string | undefined>);
}

export interface CallbackSigningInput {
  readonly productId: string;
  readonly deliveryId: string;
  readonly outboxEventId: string;
  readonly eventType: string;
  readonly callbackUrl: string;
}

export interface CallbackDeliveryResult {
  readonly deliveryId?: string;
  readonly status: "none" | CallbackDeliveryRecord["status"];
  readonly attempts?: number;
  readonly outboxEventId?: string;
  readonly lastError?: string;
}

export class CallbackDeliveryService {
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly now: () => string;
  private readonly hmacSecret: CallbackDeliveryServiceOptions["hmacSecret"];

  constructor(private readonly repositories: Pick<WaggleRepositories, "productIntegrations" | "providerInstallations" | "runProviderSurfaces" | "outboxEvents" | "callbackDeliveries">, options: CallbackDeliveryServiceOptions = {}) {
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? (() => new Date().toISOString());
    this.hmacSecret = options.hmacSecret;
  }

  async deliverNext(): Promise<CallbackDeliveryResult> {
    const timestamp = this.now();
    const delivery = (await this.repositories.callbackDeliveries.list())
      .filter((candidate) => (candidate.status === "pending" || candidate.status === "failed") && candidate.nextAttemptAt <= timestamp)
      .sort((left, right) => left.nextAttemptAt.localeCompare(right.nextAttemptAt))[0];
    if (delivery === undefined) return { status: "none" };

    const outbox = await this.repositories.outboxEvents.get(delivery.outboxEventId);
    if (outbox === undefined || delivery.callbackUrl === undefined) {
      const deadLetter = markDeliveryFailed(delivery, timestamp, "missing_outbox_or_callback_url", true);
      await this.repositories.callbackDeliveries.upsert(deadLetter);
      if (outbox !== undefined) await this.repositories.outboxEvents.upsert({ ...outbox, status: "dead_letter", updatedAt: timestamp });
      return { deliveryId: deadLetter.id, status: deadLetter.status, attempts: deadLetter.attempts, outboxEventId: delivery.outboxEventId, ...(deadLetter.lastError === undefined ? {} : { lastError: deadLetter.lastError }) };
    }
    const delivering: CallbackDeliveryRecord = { ...delivery, status: "delivering", updatedAt: timestamp };
    await this.repositories.callbackDeliveries.upsert(delivering);
    await this.repositories.outboxEvents.upsert({ ...outbox, status: "delivering", attempts: outbox.attempts + 1, updatedAt: timestamp });

    try {
      const providerInstallationId = providerCallbackInstallationId(delivery.callbackUrl);
      if (providerInstallationId !== undefined) {
        await this.deliverProviderCallback({ delivery, outbox, providerInstallationId });
      } else {
        const integration = await this.repositories.productIntegrations.get(delivery.productId);
        if (integration === undefined) throw new Error("missing_product_integration_for_callback");
        const request = await createCallbackRequest({ delivery, outbox, manifest: integration.manifest, timestamp, hmacSecret: this.hmacSecret });
        const response = await this.fetchImpl(delivery.callbackUrl, {
          method: "POST",
          headers: request.headers,
          body: request.body
        });
        if (!response.ok) throw new Error(`callback_http_${response.status}`);
      }
      const delivered: CallbackDeliveryRecord = { ...delivering, status: "delivered", attempts: delivering.attempts + 1, updatedAt: this.now() };
      await this.repositories.callbackDeliveries.upsert(delivered);
      await this.repositories.outboxEvents.upsert({ ...outbox, status: "delivered", attempts: outbox.attempts + 1, updatedAt: delivered.updatedAt });
      return { deliveryId: delivered.id, status: delivered.status, attempts: delivered.attempts, outboxEventId: outbox.id };
    } catch (error) {
      const failed = markDeliveryFailed(delivering, this.now(), error instanceof Error ? error.message : String(error), delivering.attempts + 1 >= 3);
      await this.repositories.callbackDeliveries.upsert(failed);
      await this.repositories.outboxEvents.upsert({ ...outbox, status: failed.status === "dead_letter" ? "dead_letter" : "failed", attempts: outbox.attempts + 1, updatedAt: failed.updatedAt });
      return { deliveryId: failed.id, status: failed.status, attempts: failed.attempts, outboxEventId: outbox.id, ...(failed.lastError === undefined ? {} : { lastError: failed.lastError }) };
    }
  }

  private async deliverProviderCallback(input: { readonly delivery: CallbackDeliveryRecord; readonly outbox: OutboxEventRecord; readonly providerInstallationId: string }): Promise<void> {
    const installation = await this.repositories.providerInstallations.get(input.providerInstallationId);
    if (installation === undefined || installation.status !== "active") throw new Error("provider_callback_installation_not_active");
    const surface = (await this.repositories.runProviderSurfaces.list()).find((candidate) => candidate.runId === input.delivery.runId && (candidate.callbacks.some((callback) => callback.providerInstallationId === installation.id && callback.eventType === input.outbox.eventType) || isConfirmationCallbackEvent(input.outbox.eventType) && candidate.confirmations.some((confirmation) => confirmation.providerInstallationId === installation.id)));
    if (surface === undefined || input.delivery.runId === undefined) throw new Error("provider_callback_surface_missing");
    const response = await new ProviderHttpClient({ now: this.now, credentialResolver: providerCredentialResolverFromEnv }).deliverCallback({
      installation,
      projectId: surface.projectId,
      sessionId: surface.sessionId,
      runId: input.delivery.runId,
      agentPackageId: surface.agentPackageId,
      actorRef: surface.actorRef,
      payload: { eventId: input.outbox.id, eventType: input.outbox.eventType, sequence: 0, runId: input.delivery.runId, payload: input.outbox.payload, idempotencyKey: input.delivery.idempotencyKey }
    });
    if (response === undefined || !(response.status === "ok" || response.status === "degraded") || response.output?.accepted !== true) throw new Error("provider_callback_delivery_rejected");
  }
}

interface CreateCallbackRequestInput {
  readonly delivery: CallbackDeliveryRecord;
  readonly outbox: OutboxEventRecord;
  readonly manifest: ProductIntegrationManifest;
  readonly timestamp: string;
  readonly hmacSecret: CallbackDeliveryServiceOptions["hmacSecret"];
}

async function createCallbackRequest(input: CreateCallbackRequestInput): Promise<{ readonly headers: Record<string, string>; readonly body: string }> {
  const body = JSON.stringify({
    kind: "waggle.callback",
    deliveryId: input.delivery.id,
    outboxEventId: input.outbox.id,
    eventType: input.outbox.eventType,
    event: input.outbox.payload,
    idempotencyKey: input.delivery.idempotencyKey,
    timestamp: input.timestamp
  });
  const headers: Record<string, string> = {
    "content-type": "application/json",
    [callbackHeaderNames.deliveryId]: input.delivery.id,
    [callbackHeaderNames.eventId]: input.outbox.id,
    [callbackHeaderNames.eventType]: input.outbox.eventType,
    [callbackHeaderNames.idempotencyKey]: input.delivery.idempotencyKey,
    [callbackHeaderNames.timestamp]: input.timestamp
  };
  if (input.manifest.callback.auth === "hmac") {
    const secret = await resolveHmacSecret(input.hmacSecret, {
      productId: input.delivery.productId,
      deliveryId: input.delivery.id,
      outboxEventId: input.outbox.id,
      eventType: input.outbox.eventType,
      callbackUrl: input.delivery.callbackUrl ?? ""
    });
    if (secret === undefined) {
      throw new Error("callback_hmac_secret_missing");
    }
    headers[callbackHeaderNames.signature] = signCallbackBody(secret, input.timestamp, body);
  }
  return { headers, body };
}

async function resolveHmacSecret(hmacSecret: CallbackDeliveryServiceOptions["hmacSecret"], input: CallbackSigningInput): Promise<string | undefined> {
  if (typeof hmacSecret === "function") return hmacSecret(input);
  return hmacSecret;
}

function signCallbackBody(secret: string, timestamp: string, body: string): string {
  return `${callbackSignaturePrefix}${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

function createCallbackDelivery(manifest: ProductIntegrationManifest, outbox: OutboxEventRecord, input: DurableCallbackInput): CallbackDeliveryRecord | undefined {
  if (manifest.callback.protocol === "none") return undefined;
  if (manifest.callback.eventTypes !== undefined && !manifest.callback.eventTypes.includes(input.eventType)) return undefined;
  const timestamp = input.now;
  return {
    id: `callback_${outbox.id}`,
    outboxEventId: outbox.id,
    productId: input.productId,
    ...(input.runId === undefined ? {} : { runId: input.runId }),
    ...(manifest.callback.url === undefined ? {} : { callbackUrl: manifest.callback.url }),
    status: "pending",
    idempotencyKey: `callback:${outbox.id}`,
    attempts: 0,
    nextAttemptAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function providerCallbackDeliveries(surfaces: readonly { readonly runId: string; readonly callbacks: readonly { readonly eventType: string; readonly providerInstallationId: string; readonly providerId: string }[]; readonly confirmations: readonly { readonly providerInstallationId: string; readonly providerId: string }[] }[], outbox: OutboxEventRecord, input: DurableCallbackInput): readonly CallbackDeliveryRecord[] {
  const targets = new Map<string, { readonly providerInstallationId: string; readonly providerId: string }>();
  for (const surface of surfaces.filter((candidate) => candidate.runId === input.runId)) {
    for (const callback of surface.callbacks.filter((candidate) => candidate.eventType === input.eventType)) targets.set(callback.providerInstallationId, callback);
    if (isConfirmationCallbackEvent(input.eventType)) {
      for (const confirmation of surface.confirmations) targets.set(confirmation.providerInstallationId, confirmation);
    }
  }
  return Array.from(targets.values()).map((target) => ({
    id: `callback_provider_${outbox.id}_${target.providerInstallationId}`,
    outboxEventId: outbox.id,
    productId: target.providerId,
    ...(input.runId === undefined ? {} : { runId: input.runId }),
    callbackUrl: `provider://${target.providerInstallationId}/callbacks.deliver`,
    status: "pending",
    idempotencyKey: `callback:${outbox.id}:${target.providerInstallationId}`,
    attempts: 0,
    nextAttemptAt: input.now,
    createdAt: input.now,
    updatedAt: input.now
  }));
}

function isConfirmationCallbackEvent(eventType: string): boolean {
  return eventType === "business_effect.proposed" || eventType === "confirmation.required";
}

function providerCallbackInstallationId(callbackUrl: string | undefined): string | undefined {
  if (callbackUrl === undefined || !callbackUrl.startsWith("provider://") || !callbackUrl.endsWith("/callbacks.deliver")) return undefined;
  return callbackUrl.slice("provider://".length, -"/callbacks.deliver".length);
}

function markDeliveryFailed(delivery: CallbackDeliveryRecord, timestamp: string, error: string, deadLetter: boolean): CallbackDeliveryRecord {
  const attempts = delivery.attempts + 1;
  return {
    ...delivery,
    status: deadLetter ? "dead_letter" : "failed",
    attempts,
    nextAttemptAt: new Date(Date.parse(timestamp) + attempts * 1_000).toISOString(),
    updatedAt: timestamp,
    lastError: sanitizeError(error)
  };
}

function safeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "_");
}

function sanitizeError(value: string): string {
  return value.replace(/(token|secret|password|key)=([^\s]+)/gi, "$1=[redacted]").slice(0, 512);
}
