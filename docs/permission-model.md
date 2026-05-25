# Permission Model

BeeLoop decisions are `allow`, `ask`, or `deny`. The default is always `deny`.

## Decision flow

The v0.7 target decision order is:

```text
validate run exists and is not expired
  ↓
validate RunPermissionBoundary
  ↓
validate packageId / sessionId / packageVersion
  ↓
validate tool registration
  ↓
validate package manifest allows tool
  ↓
validate workspace policy and user delegated scope
  ↓
validate resource scope and input schema
  ↓
validate risk level and confirmation policy
  ↓
return allow / ask / deny
  ↓
write permission audit
```

The current executable `evaluateToolCall` implementation covers the core fail-closed subset: tool name validation, required RunPermissionBoundary presence/expiry, package/session/workspace match, protected family denial, boundary denied/allowed tools, tool definition presence/validation, high-risk confirmation requirement, and final allow/ask/deny. PackageVersion/user/resource/input schema/rate-limit/idempotency checks are reserved in contracts and Tool Proxy plans but are not yet executable persistence-backed checks.

## Red lines

Agents cannot modify packages, policies, tool definitions, model providers, host files, product databases, Redis, object storage, Kubernetes API, Docker socket, or arbitrary HTTP endpoints. RunPermissionBoundary is one run's minimum execution boundary and is not a user login token or service token.
