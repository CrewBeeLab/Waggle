# Tool Registry and Tool Proxy

Tools are structured product capabilities, not arbitrary HTTP or shell access. A ToolDefinition must declare schema, scope, risk, allowed agents/modes, confirmation policy, timeout, implementation endpoint, and audit policy. The v0.3 SDK contract also reserves optional implementation type, endpoint alias, idempotency, rate limit, and structured audit metadata fields so the current contract can evolve into the mature Tool Proxy without changing the package boundary.

## Current SDK ToolDefinition contract

```ts
export interface ToolDefinition<Input = unknown, Output = unknown> {
  name: string;
  version: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  implementationType?: "product_api" | "beeloop_builtin" | "external_adapter";
  endpoint?: string;
  requiredScope: string;
  riskLevel: "low" | "medium" | "high" | "critical" | "system";
  confirmationRequired: boolean;
  allowedAgents: string[];
  allowedModes: string[];
  resourceScopes: string[];
  implementationEndpoint: string;
  auditPolicy: string;
  timeoutMs: number;
  retryPolicy: { maxAttempts: number };
  idempotency?: { required: boolean; keyFields: string[] };
  rateLimit?: { perRun: number; perMinute: number };
  audit?: { level: "summary" | "full" | "redacted"; redactFields: string[] };
  effect: "read" | "propose" | "draft" | "event" | "write" | "destructive";
  directBusinessWrite: boolean;
}
```

## Tool Proxy path

```text
Agent tool call
  ↓
PI Adapter intercepts
  ↓
BeeLoop Tool Proxy
  ↓
Schema Validation
  ↓
Capability Token Validation
  ↓
Permission Guard
  ↓
Rate Limiter
  ↓
Idempotency Check
  ↓
Product API / BeeLoop internal tool
  ↓
Result Redactor
  ↓
Trace + Audit
  ↓
Return to Agent
```

PlanBee tools are implemented by PlanBee Internal Agent Tool API. BeeLoop does not access PlanBee DB.
