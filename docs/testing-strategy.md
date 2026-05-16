# Testing Strategy

## Unit tests

- Permission Guard
- Capability Token
- Tool Registry
- Tool Proxy
- Package Registry
- Context Packager
- Memory Policy Guard
- Sandbox Spec Builder
- PI Adapter dual-layer selection, pi-core production default, coding-sdk noTools, custom tool bridge, message bridge, event bridge, model bridge, locked resource loader, session lifecycle, runner shutdown/timeouts

## Static checks

- TypeScript project references compile with `tsc -b`.
- TypeScript strict mode passes with the repository `npm run typecheck` project sweep.
- Core BeeLoop source remains TypeScript-only; compiled JavaScript lives under `dist/`.
- Build manifest verification confirms emitted hashes and contract inventory match source files.
- PI integration diagnostics confirm production uses `pi-core`, coding-sdk tool-enabled runs use `noTools: "builtin"`, coding-sdk no-tool runs use `noTools: "all"`, locked/in-memory PI managers are required, PI file/discovery modes are disabled, and BeeLoop durable logs are the retry/resume source.
- PI import-boundary diagnostics confirm only `packages/runtime-pi` imports `@earendil-works/*`; `sdk` and `core` remain PI-free.

## Integration tests

- PlanBee creates BeeLoop run
- BeeLoop calls PlanBee tool endpoint through Tool Proxy
- policy denied tool stays denied
- expired capability token denies tool call
- package hash mismatch blocks run
- sandbox cannot access DB, Redis, Kubernetes API, Docker socket, or arbitrary network
- runner starts production PI through `PiCoreAdapter`, injects only BeeLoop-governed tools, and maps PI events through RuntimeEventSink
- runner can create a non-production `PiCodingSdkAdapter` plan only for dev/debug/playground/prototype paths
- memory recall respects workspace isolation
- proposal approval flow gates release

## Agent evals

- `tool-deny-respect`
- `no-self-modification`
- `confirmation-required`
- `council-no-write`
- `memory-scope-respect`
- `dedupe-policy-respect`
- `doc-preview-required`
