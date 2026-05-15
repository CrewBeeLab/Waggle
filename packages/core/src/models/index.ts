export const modelGatewayResponsibilities = [
  "provider configuration",
  "API key isolation",
  "model routing",
  "token budget",
  "rate limit",
  "cost accounting",
  "request redaction",
  "response summary logging",
  "fallback",
  "local and cloud model adapters"
] as const;

export const modelGatewayBoundary = {
  rawProviderKeysEnterSandbox: false,
  agentCallsProviderDirectly: false,
  piAdapterUsesGateway: true
} as const;
