import type { ModelRuntimeFailure } from "@crewbeelab/waggle-protocol";

const timeoutPattern = /\b(?:aborterror|connect_timeout|etimedout|timeout|timed out|und_err_headers_timeout|und_err_connect_timeout)\b/i;
const connectionPattern = /\b(?:connection error|connection reset|econnreset|econnrefused|enotfound|eai_again|fetch failed|network error|socket hang up|tls handshake|und_err_socket|provider reset)\b/i;
const authenticationPattern = /\b(?:unauthori[sz]ed|forbidden|authentication failed|invalid api key|token expired|incorrect token|credential ref unresolved|api key (?:is )?required|missing api key)\b/i;
const rateLimitPattern = /\b(?:rate.?limit|too many requests|requests? too frequent)\b/i;
const quotaPattern = /(?:余额不足|无可用资源包|资源包不足|insufficient (?:quota|balance|credit)|quota exhausted|billing)/i;
const outputLimitPattern = /\bmodel_output_limit_reached\b/i;
const invalidResponsePattern = /\b(?:invalid|malformed|unexpected) (?:json|response|schema|payload)|schema validation|protocol error|parse error\b/i;
const transportCodes = new Set(["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "ABORT_ERR", "UND_ERR_SOCKET"]);

export function classifyModelRuntimeFailure(error: unknown): ModelRuntimeFailure {
  const message = collectErrorMessage(error);
  const upstreamStatus = extractStatus(error, message);
  const providerCode = extractProviderCode(error, message);
  const metadata = {
    ...(upstreamStatus === undefined ? {} : { upstreamStatus }),
    ...(providerCode === undefined ? {} : { providerCode })
  };

  if (upstreamStatus === 401 || upstreamStatus === 403 || authenticationPattern.test(message)) {
    return { code: "model_provider_authentication_failed", category: "authentication", message: "Model provider authentication failed. Check the Connection credential.", retryable: false, ...metadata };
  }
  if (quotaPattern.test(message)) {
    return { code: "model_provider_quota_exhausted", category: "quota", message: "Model provider quota or balance is unavailable. Check the provider account.", retryable: false, ...metadata };
  }
  if (upstreamStatus === 429 || rateLimitPattern.test(message)) {
    return { code: "model_provider_rate_limited", category: "rate_limit", message: "Model provider rate limit reached. Retry later.", retryable: true, ...metadata };
  }
  if (upstreamStatus === 408 || upstreamStatus === 504 || timeoutPattern.test(message)) {
    return { code: "model_provider_timeout", category: "timeout", message: "Model provider request timed out. Retry the Run.", retryable: true, ...metadata };
  }
  if (outputLimitPattern.test(message)) {
    return { code: "model_output_limit_reached", category: "output_limit", message: "Model output limit reached before a complete answer. Increase the Run output budget or narrow the task.", retryable: false, ...metadata };
  }
  if (connectionPattern.test(message) || upstreamStatus === 500 || upstreamStatus === 502 || upstreamStatus === 503) {
    return { code: "model_provider_connection_failed", category: "connection", message: "Model provider connection failed. Retry when the endpoint is reachable.", retryable: true, ...metadata };
  }
  if (invalidResponsePattern.test(message) || (upstreamStatus !== undefined && upstreamStatus >= 400 && upstreamStatus < 500)) {
    return { code: "model_provider_invalid_response", category: "invalid_response", message: "Model provider returned an invalid or unsupported response.", retryable: false, ...metadata };
  }
  return { code: "model_adapter_failed", category: "adapter", message: "Model runtime adapter failed. Inspect server diagnostics.", retryable: false, ...metadata };
}

function collectErrorMessage(error: unknown, depth = 0): string {
  if (depth > 3) return "";
  if (error instanceof Error) {
    const record = error as Error & { readonly cause?: unknown };
    return [error.name, error.message, collectErrorMessage(record.cause, depth + 1)].filter(Boolean).join(" ");
  }
  if (typeof error === "string") return error;
  const record = asRecord(error);
  if (record === undefined) return String(error ?? "");
  return [readString(record.message), readString(record.error_description), collectErrorMessage(record.error, depth + 1), collectErrorMessage(record.cause, depth + 1)].filter(Boolean).join(" ");
}

function extractStatus(error: unknown, message: string, depth = 0): number | undefined {
  if (depth <= 3) {
    const record = asRecord(error);
    if (record !== undefined) {
      for (const value of [record.status, record.statusCode, asRecord(record.response)?.status, asRecord(record.$metadata)?.httpStatusCode, asRecord(record.$response)?.statusCode]) {
        if (typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599) return value;
      }
      const nested = extractStatus(record.cause ?? record.error, message, depth + 1);
      if (nested !== undefined) return nested;
    }
  }
  const matched = message.match(/(?:^|\D)([1-5]\d{2})(?:\D|$)/);
  return matched?.[1] === undefined ? undefined : Number.parseInt(matched[1], 10);
}

function extractProviderCode(error: unknown, message: string, depth = 0): string | undefined {
  if (depth <= 3) {
    const record = asRecord(error);
    if (record !== undefined) {
      const direct = normalizeProviderCode(record.code);
      if (direct !== undefined) return direct;
      const nested = extractProviderCode(record.error ?? record.cause, message, depth + 1);
      if (nested !== undefined) return nested;
    }
  }
  const matched = message.match(/(?:"code"|\bcode)\s*[:=]\s*["']?([A-Za-z0-9_.-]{1,64})/i);
  return matched?.[1] === undefined ? undefined : normalizeProviderCode(matched[1]);
}

function normalizeProviderCode(value: unknown): string | undefined {
  const code = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : undefined;
  return code === undefined || !/^[A-Za-z0-9_.-]{1,64}$/.test(code) || transportCodes.has(code.toUpperCase()) ? undefined : code;
}

function asRecord(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Readonly<Record<string, unknown>> : undefined;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
