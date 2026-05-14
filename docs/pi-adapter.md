# PI Runtime Adapter

PI is BeeLoop's first runtime adapter. It is not BeeLoop's permission system.

## Production adapter requirements

```ts
createAgentSession({
  noTools: "all",
  cwd: sandbox.cwd,
  customTools: beeloopInjectedTools,
  resourceLoader: signedPackageResourceLoader,
  modelRegistry: beeloopModelRegistry,
  authStorage: beeloopModelGatewayAuthStorage,
  sessionManager: beeloopSessionManager
})
```

BeeLoop production must not use PI default tool discovery or untrusted extension discovery. Only BeeLoop-signed packages and BeeLoop Tool Proxy tools may be injected.
