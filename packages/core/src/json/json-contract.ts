export type JsonRecord = Record<string, unknown>;

// Core keeps this local guard beside validation code; it is structurally equivalent to the SDK JsonObject contract.
export function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}

export function readStringArray(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : undefined;
}
