export function encodeRetryPlan(plan) {
  return JSON.stringify(plan);
}

export function decodeRetryPlan(text) {
  return JSON.parse(text);
}
