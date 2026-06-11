import { createHmac } from "node:crypto";
import type { JsonObject, ProductIntegrationManifest, ToolDefinition } from "@crewbeelab/waggle-protocol";
import { isJsonRecord } from "../json/json-contract.js";
import { stableHash } from "./runtime-tool-executor-helpers.js";

export interface ProductToolProviderClient {
  call(input: ProductToolProviderCallInput): Promise<ProductToolProviderCallResult>;
}

export interface ProductToolProviderCallInput {
  readonly productId: string;
  readonly runId: string;
  readonly sessionId: string;
  readonly workspaceId: string;
  readonly actorUserId: string;
  readonly toolCallId: string;
  readonly toolDefinition: ToolDefinition;
  readonly input: JsonObject;
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export interface ProductToolProviderCallResult {
  readonly output: JsonObject;
}

export type ProductToolProviderFetch = (url: string, init: ProductToolProviderFetchInit) => Promise<ProductToolProviderFetchResponse>;

export interface ProductToolProviderFetchInit {
  readonly method: "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly signal?: AbortSignal;
}

export interface ProductToolProviderFetchResponse {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface HttpProductToolProviderClientOptions {
  readonly productIntegration: ProductIntegrationManifest;
  readonly fetch?: ProductToolProviderFetch;
  readonly serviceToken?: string | ((input: ProductToolProviderCallInput) => string | undefined | Promise<string | undefined>);
  readonly hmacSecret?: string | ((input: ProductToolProviderCallInput) => string | undefined | Promise<string | undefined>);
  readonly retryDelay?: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
}

export class ProductToolProviderCallError extends Error {
  constructor(
    readonly reason: string,
    readonly statusCode?: number
  ) {
    super(statusCode === undefined ? reason : `${reason}: ${statusCode}`);
    this.name = "ProductToolProviderCallError";
  }
}

export class HttpProductToolProviderClient implements ProductToolProviderClient {
  private readonly fetchImplementation: ProductToolProviderFetch;

  constructor(private readonly options: HttpProductToolProviderClientOptions) {
    this.fetchImplementation = options.fetch ?? globalFetch;
  }

  async call(input: ProductToolProviderCallInput): Promise<ProductToolProviderCallResult> {
    const baseUrl = this.options.productIntegration.toolProvider.baseUrl;
    if (baseUrl === undefined) {
      throw new ProductToolProviderCallError("product_tool_provider_base_url_missing");
    }
    const protocol = this.options.productIntegration.toolProvider.protocol ?? "http";
    if (protocol !== "http") {
      throw new ProductToolProviderCallError("product_tool_provider_protocol_unsupported");
    }

    const requestUrl = resolveProductToolProviderUrl(baseUrl, input.toolDefinition);
    const requestBody = JSON.stringify(createProductToolProviderRequest(input));
    const headers = await this.createHeaders(input, requestBody);
    const timeoutMs = input.toolDefinition.timeoutMs || this.options.productIntegration.toolProvider.timeoutMs;
    const maxAttempts = shouldRetryToolProviderCall(input) ? Math.max(1, input.toolDefinition.retryPolicy?.maxAttempts ?? this.options.productIntegration.toolProvider.retryPolicy.maxAttempts) : 1;
    let lastError: ProductToolProviderCallError | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const abortScope = createProviderAbortScope(input.signal, timeoutMs);
      try {
        const response = await this.fetchImplementation(requestUrl, {
          method: "POST",
          headers,
          body: requestBody,
          signal: abortScope.signal
        });
        abortScope.dispose();
        if (!response.ok) {
          const error = new ProductToolProviderCallError("product_tool_provider_http_error", response.status);
          if (attempt < maxAttempts && isRetryableStatus(response.status)) {
            lastError = error;
            await this.delayBeforeRetry(attempt, input.signal);
            continue;
          }
          throw error;
        }
        return parseProductToolProviderResponse(await readProductToolProviderJson(response));
      } catch (error) {
        const normalized = normalizeProductToolProviderError(error, abortScope.reason());
        abortScope.dispose();
        if (attempt < maxAttempts && normalized.reason !== "product_tool_provider_timeout" && normalized.reason !== "product_tool_provider_aborted") {
          lastError = normalized;
          await this.delayBeforeRetry(attempt, input.signal);
          continue;
        }
        throw normalized;
      }
    }

    throw lastError ?? new ProductToolProviderCallError("product_tool_provider_error");
  }

  private async createHeaders(input: ProductToolProviderCallInput, requestBody: string): Promise<Readonly<Record<string, string>>> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-waggle-product-id": input.productId,
      "x-waggle-run-id": input.runId,
      "x-waggle-session-id": input.sessionId,
      "x-waggle-tool-call-id": input.toolCallId,
      "x-waggle-tool-name": input.toolDefinition.name,
      "x-waggle-request-body-sha256": stableHash(requestBody)
    };
    if (input.idempotencyKey !== undefined) {
      headers["idempotency-key"] = input.idempotencyKey;
    }
    const auth = this.options.productIntegration.toolProvider.auth;
    if (auth === "service_token") {
      const token = await resolveServiceToken(this.options.serviceToken, input);
      if (token === undefined || token.length === 0) {
        throw new ProductToolProviderCallError("product_tool_provider_service_token_missing");
      }
      headers.authorization = `Bearer ${token}`;
    } else if (auth !== "none") {
      if (auth !== "hmac") {
        throw new ProductToolProviderCallError("product_tool_provider_auth_unsupported");
      }
      const secret = await resolveHmacSecret(this.options.hmacSecret, input);
      if (secret === undefined || secret.length === 0) {
        throw new ProductToolProviderCallError("product_tool_provider_hmac_secret_missing");
      }
      headers["x-waggle-signature"] = signProductToolProviderRequest(secret, requestBody);
    }
    return headers;
  }

  private async delayBeforeRetry(attempt: number, signal: AbortSignal | undefined): Promise<void> {
    const backoffMs = Math.max(0, this.options.productIntegration.toolProvider.retryPolicy.backoffMs ?? 0) * attempt;
    if (backoffMs === 0) {
      return;
    }
    if (isAbortSignalAborted(signal)) {
      throw new ProductToolProviderCallError("product_tool_provider_aborted");
    }
    const delay = this.options.retryDelay ?? defaultRetryDelay;
    await delay(backoffMs, signal);
    if (isAbortSignalAborted(signal)) {
      throw new ProductToolProviderCallError("product_tool_provider_aborted");
    }
  }
}

function isAbortSignalAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function createProductToolProviderRequest(input: ProductToolProviderCallInput): JsonObject {
  return {
    kind: "waggle.product_tool_call",
    productId: input.productId,
    runId: input.runId,
    sessionId: input.sessionId,
    workspaceId: input.workspaceId,
    actorUserId: input.actorUserId,
    toolCallId: input.toolCallId,
    toolName: input.toolDefinition.name,
    input: input.input,
    ...(input.idempotencyKey === undefined ? {} : { idempotencyKey: input.idempotencyKey })
  };
}

async function resolveServiceToken(
  serviceToken: HttpProductToolProviderClientOptions["serviceToken"],
  input: ProductToolProviderCallInput
): Promise<string | undefined> {
  if (typeof serviceToken === "function") {
    return serviceToken(input);
  }
  return serviceToken;
}

async function resolveHmacSecret(
  hmacSecret: HttpProductToolProviderClientOptions["hmacSecret"],
  input: ProductToolProviderCallInput
): Promise<string | undefined> {
  if (typeof hmacSecret === "function") {
    return hmacSecret(input);
  }
  return hmacSecret;
}

function signProductToolProviderRequest(secret: string, requestBody: string): string {
  return `sha256=${createHmac("sha256", secret).update(requestBody).digest("hex")}`;
}

function resolveProductToolProviderUrl(baseUrl: string, toolDefinition: ToolDefinition): string {
  const endpoint = toolDefinition.endpoint;
  if (endpoint === undefined || endpoint.length === 0) {
    return baseUrl;
  }
  if (endpoint.startsWith("//") || /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(endpoint)) {
    throw new ProductToolProviderCallError("product_tool_provider_absolute_endpoint_forbidden");
  }
  if (endpoint.startsWith("/")) {
    const base = new URL(baseUrl);
    return `${base.origin}${endpoint}`;
  }
  return new URL(endpoint, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();
}

function shouldRetryToolProviderCall(input: ProductToolProviderCallInput): boolean {
  return input.toolDefinition.effect === "read" || input.idempotencyKey !== undefined;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

async function readProductToolProviderJson(response: ProductToolProviderFetchResponse): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ProductToolProviderCallError("product_tool_provider_invalid_json", response.status);
  }
}

function parseProductToolProviderResponse(payload: unknown): ProductToolProviderCallResult {
  if (!isJsonRecord(payload)) {
    throw new ProductToolProviderCallError("product_tool_provider_invalid_response");
  }
  if (payload.status === "ok") {
    if (!isJsonRecord(payload.output)) {
      throw new ProductToolProviderCallError("product_tool_provider_invalid_output");
    }
    return { output: payload.output };
  }
  if ("status" in payload && payload.status !== "ok") {
    throw new ProductToolProviderCallError("product_tool_provider_non_ok_result");
  }
  if (isJsonRecord(payload.output)) {
    return { output: payload.output };
  }
  return { output: payload };
}

export function normalizeProductToolProviderError(error: unknown, abortReason?: ProductToolProviderCallError): ProductToolProviderCallError {
  if (error instanceof ProductToolProviderCallError) {
    return error;
  }
  if (abortReason !== undefined) {
    return abortReason;
  }
  if (error instanceof Error && error.name === "AbortError") {
    return new ProductToolProviderCallError("product_tool_provider_timeout");
  }
  if (error instanceof Error && error.message === "product_tool_provider_timeout") {
    return new ProductToolProviderCallError("product_tool_provider_timeout");
  }
  return new ProductToolProviderCallError("product_tool_provider_error");
}

function createProviderAbortScope(parentSignal: AbortSignal | undefined, timeoutMs: number): ProviderAbortScope {
  const controller = new AbortController();
  let reason: ProductToolProviderCallError | undefined;
  const timeout = setTimeout(() => {
    reason = new ProductToolProviderCallError("product_tool_provider_timeout");
    controller.abort(reason);
  }, timeoutMs);
  const abortFromParent = (): void => {
    reason = new ProductToolProviderCallError("product_tool_provider_aborted");
    controller.abort(reason);
  };
  if (parentSignal?.aborted === true) {
    abortFromParent();
  } else {
    parentSignal?.addEventListener("abort", abortFromParent, { once: true });
  }
  return {
    signal: controller.signal,
    reason: () => reason,
    dispose: () => {
      clearTimeout(timeout);
      parentSignal?.removeEventListener("abort", abortFromParent);
    }
  };
}

interface ProviderAbortScope {
  readonly signal: AbortSignal;
  reason(): ProductToolProviderCallError | undefined;
  dispose(): void;
}

function defaultRetryDelay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted === true) {
    return Promise.reject(new ProductToolProviderCallError("product_tool_provider_aborted"));
  }
  return new Promise((resolve, reject) => {
    const cleanup = (): void => signal?.removeEventListener("abort", abort);
    const timeout = setTimeout(() => {
      cleanup();
      resolve();
    }, milliseconds);
    const abort = (): void => {
      clearTimeout(timeout);
      cleanup();
      reject(new ProductToolProviderCallError("product_tool_provider_aborted"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

const globalFetch: ProductToolProviderFetch = async (url, init) => {
  const response = await fetch(url, init);
  return {
    ok: response.ok,
    status: response.status,
    json: () => response.json(),
    text: () => response.text()
  };
};
