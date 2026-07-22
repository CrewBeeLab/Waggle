import { clampInteger } from "./numbers.mjs";

const defaultCodes = ["ETIMEDOUT", "ECONNRESET", "HTTP_429", "HTTP_503"];

export function normalizeRetryPolicy(input = {}) {
  return {
    maxAttempts: clampInteger(input.maxAttempts, 1, 8, 3),
    baseDelayMs: clampInteger(input.baseDelayMs, 0, 60_000, 250),
    retryableCodes: Array.isArray(input.retryableCodes) ? [...input.retryableCodes] : [...defaultCodes]
  };
}

export function delayForAttempt(policy, attempt) {
  if (attempt <= 1) return 0;
  return policy.baseDelayMs * (2 ** (attempt - 2));
}
