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
- PI Adapter noTools, custom tool bridge, event bridge, locked resource loader, session lifecycle

## Static checks

- TypeScript project references compile with `tsc -b`.
- TypeScript strict mode passes with the repository `npm run typecheck` project sweep.
- Core BeeLoop source remains TypeScript-only; compiled JavaScript lives under `dist/`.
- Build manifest verification confirms emitted hashes and contract inventory match source files.
- PI integration diagnostics confirm tool-enabled runs use `noTools: "builtin"`, no-tool runs use `noTools: "all"`, and locked/in-memory PI managers are required.

## Integration tests

- PlanBee creates BeeLoop run
- BeeLoop calls PlanBee tool endpoint through Tool Proxy
- policy denied tool stays denied
- expired capability token denies tool call
- package hash mismatch blocks run
- sandbox cannot access DB, Redis, Kubernetes API, Docker socket, or arbitrary network
- runner starts PI through runtime-pi, injects only BeeLoop custom tools, and maps PI events through RuntimeEventSink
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
