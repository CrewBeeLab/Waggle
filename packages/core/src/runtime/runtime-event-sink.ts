export const runtimeEventSinkResponsibilities = [
  "assign run-scoped event sequence",
  "normalize runtime adapter events",
  "redact thinking and raw model payload by audience",
  "persist BeeLoop trace events",
  "forward product-safe callbacks or SSE events",
  "record audit events for permission and tool decisions"
] as const;

export const runtimeEventSinkBoundaries = {
  ownsTracePersistence: true,
  ownsBusinessPersistence: false,
  storesRawModelProviderKeys: false,
  ordinaryUserSeesThinkingByDefault: false
} as const;
