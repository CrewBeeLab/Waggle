# Permission Model

BeeLoop decisions are `allow`, `ask`, or `deny`. The default is always `deny`.

## Decision flow

```text
validate run exists and is not expired
  ↓
validate capability token
  ↓
validate agentId / mode / packageVersion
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

## Red lines

Agents cannot modify packages, policies, tool definitions, model providers, host files, product databases, Redis, object storage, Kubernetes API, Docker socket, or arbitrary HTTP endpoints. Capability tokens describe one run's minimum ability boundary and are not user login tokens or service tokens.
