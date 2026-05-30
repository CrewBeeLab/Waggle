export const traceCoverage = [
  "input summary",
  "context packing summary",
  "model call summary",
  "tool call",
  "permission decision",
  "memory recall",
  "card emitted",
  "product callback",
  "sandbox lifecycle",
  "errors and retries"
] as const;

export const redactionLevels = ["none", "partial", "full"] as const;
