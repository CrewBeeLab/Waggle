import type { JsonObject, ProductIntegrationManifest } from "@crewbeelab/waggle-protocol";
import type { CallbackDeliveryRecord, OutboxEventRecord, WaggleRepositories } from "../storage/repositories.js";

export interface DurableCallbackInput {
  readonly aggregateType: OutboxEventRecord["aggregateType"];
  readonly aggregateId: string;
  readonly productId: string;
  readonly runId?: string;
  readonly eventType: string;
  readonly payload: JsonObject;
  readonly now: string;
}

export async function scheduleDurableCallbackEvent(repositories: Pick<WaggleRepositories, "productIntegrations" | "outboxEvents" | "callbackDeliveries">, input: DurableCallbackInput): Promise<{ readonly outbox: OutboxEventRecord; readonly callback?: CallbackDeliveryRecord }> {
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
  return callback === undefined ? { outbox } : { outbox, callback };
}

export interface CallbackDeliveryServiceOptions {
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => string;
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

  constructor(private readonly repositories: Pick<WaggleRepositories, "outboxEvents" | "callbackDeliveries">, options: CallbackDeliveryServiceOptions = {}) {
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? (() => new Date().toISOString());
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
      const response = await this.fetchImpl(delivery.callbackUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-waggle-event-type": outbox.eventType,
          "x-waggle-idempotency-key": delivery.idempotencyKey
        },
        body: JSON.stringify({ event: outbox.payload, idempotencyKey: delivery.idempotencyKey })
      });
      if (!response.ok) {
        throw new Error(`callback_http_${response.status}`);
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
