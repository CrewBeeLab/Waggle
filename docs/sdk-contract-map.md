# SDK Contract Map

The SDK maps public protocol artifacts to developer-facing helpers:

| Protocol artifact | SDK surface |
|---|---|
| ProductIntegrationManifest | contracts, schemas, validators, client.productIntegrations |
| AgentPackageManifest | contracts, schemas, validators, client.agentPackages |
| ToolDefinition | contracts, schemas, validators, tool-provider |
| AgentSession public view | contracts, client.sessions |
| AgentRun public view | contracts, client.runs |
| RunPermissionBoundary public view | contracts, client.runs, client.explain |
| RunEvent | contracts, events, client.runs.events |
| BusinessEffectProposal | contracts, tool-provider builders |
| ConfirmationResult | contracts, client.runs.confirm |
| Trace/Audit public views | contracts, client.traces, client.audits |
| Error codes | errors, validators diagnostics |
