export const resilienceReadGroups = ["events", "attention", "active_tasks"];

export function parseOutageDurations(value = "60,120,180,300") {
  const durations = value.split(",").map((part) => Number(part.trim()));
  if (durations.length === 0 || durations.some((duration) => !Number.isInteger(duration) || duration < 1 || duration > 600)) {
    throw new Error("outage durations must be comma-separated whole seconds between 1 and 600");
  }
  if (durations.reduce((total, duration) => total + duration, 0) > 1_800) {
    throw new Error("total outage duration must not exceed 1800 seconds");
  }
  return durations;
}

export function classifyResilienceRequest(method, pathname) {
  if (method !== "GET") {
    if (/\/waggle\/v1\/runs\/[^/]+\/(?:execute|cancel)$/u.test(pathname)) return "mutation";
    return undefined;
  }
  if (pathname === "/waggle/v1/attention") return "attention";
  if (pathname === "/waggle/v1/active-tasks") return "active_tasks";
  if (/\/waggle\/v1\/runs\/[^/]+\/events(?::stream)?$/u.test(pathname)) return "events";
  return undefined;
}

export function createExpiredAttentionCursor(earliestCursor) {
  const decoded = JSON.parse(Buffer.from(earliestCursor, "base64url").toString("utf8"));
  if (decoded.v !== 1 || typeof decoded.t !== "string" || !Number.isFinite(Date.parse(decoded.t))) {
    throw new Error("earliest attention cursor is invalid");
  }
  return Buffer.from(JSON.stringify({ v: 1, t: new Date(Date.parse(decoded.t) - 1).toISOString(), e: "retired_acceptance_event" }), "utf8").toString("base64url");
}

export function sequenceSummary(events) {
  const sequences = events.map((event) => event.sequence).filter((sequence) => Number.isSafeInteger(sequence));
  const unique = new Set(sequences);
  let gaps = 0;
  const sorted = [...unique].sort((left, right) => left - right);
  for (let index = 1; index < sorted.length; index += 1) gaps += Math.max(0, sorted[index] - sorted[index - 1] - 1);
  return { count: sequences.length, duplicateCount: sequences.length - unique.size, gapCount: gaps, maximum: sorted.at(-1) ?? 0 };
}

export function assertPrivacySafeResilienceReport(report) {
  const forbiddenKey = /(?:^|_)(?:project|session|run|workspace|event|tool_call)?(?:id|ref|url|path|prompt|credential|payload|trace)(?:$|_)/iu;
  visit(report, (key) => {
    if (forbiddenKey.test(key)) throw new Error(`privacy-unsafe report key: ${key}`);
  });
  const serialized = JSON.stringify(report);
  for (const forbidden of ["ZAI_API_KEY", "apiKey", "baseUrl"]) {
    if (serialized.includes(forbidden)) throw new Error(`privacy-unsafe report value: ${forbidden}`);
  }
  return report;
}

function visit(value, inspectKey) {
  if (Array.isArray(value)) {
    for (const item of value) visit(item, inspectKey);
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    inspectKey(key);
    visit(child, inspectKey);
  }
}
