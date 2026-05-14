# Tool Registry and Tool Proxy

Tools are structured product capabilities, not arbitrary HTTP or shell access. A ToolDefinition must declare schema, scope, risk, allowed agents/modes, confirmation policy, rate limits, timeout, implementation endpoint, and audit level.

## Tool Proxy path

```text
Agent tool call
  ↓
PI Adapter intercepts
  ↓
BeeLoop Tool Proxy
  ↓
Permission Guard
  ↓
Schema Validator
  ↓
Capability Token Validator
  ↓
Rate Limiter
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
