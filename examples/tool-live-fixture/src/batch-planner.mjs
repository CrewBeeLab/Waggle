import { delayForAttempt, normalizeRetryPolicy } from "./retry-policy.mjs";

export function planRetryBatch(items, policyInput = {}) {
  const policy = normalizeRetryPolicy(policyInput);
  return items.map((item) => {
    const nextAttempt = item.attempt + 1;
    return {
      id: item.id,
      attempt: nextAttempt,
      retryable: policy.retryableCodes.includes(item.code) && nextAttempt <= policy.maxAttempts,
      delayMs: delayForAttempt(policy, nextAttempt),
      code: item.code
    };
  });
}
