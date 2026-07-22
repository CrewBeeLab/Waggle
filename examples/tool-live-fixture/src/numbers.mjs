export function clampInteger(value, minimum, maximum, fallback) {
  if (!Number.isInteger(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, value));
}
