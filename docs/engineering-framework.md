# Engineering Framework

BeeLoop is TypeScript-first, schema-first, contract-first, and policy-first.

## Source and runtime boundary

- Core source code is TypeScript.
- Runtime execution uses compiled JavaScript output under `dist/`.
- Tests and diagnostics import compiled artifacts to avoid relying on Node.js TypeScript type stripping.
- JavaScript is allowed for small repository scripts and tests, but not for BeeLoop core modules such as Permission Guard, Capability Token, Tool Registry, Package Registry, Runtime, Memory, Trace, Sandbox, or Product Adapter contracts.

## Required gates

```bash
npm run diagnostics
npm test
npm run typecheck
npm run build
```

The current gate model is:

1. `build:ts` compiles TypeScript project references.
2. diagnostics validate repository shape, security invariants, package manifests, tool registry contracts, and TS-only core source.
3. tests validate the compiled JS contract behavior.
4. typecheck runs each TypeScript project with `tsc -p <project>/tsconfig.json --noEmit` under strict settings.
5. build emits the BeeLoop v0.1 contract manifest.

## TypeScript strictness

The base compiler configuration enables strict checks including `strict`, `noImplicitAny`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `useUnknownInCatchVariables`, and `verbatimModuleSyntax`.

## Runtime validation stance

TypeScript protects development-time contracts; it does not replace runtime validation. BeeLoop still validates external JSON contracts for Agent Package manifests, Tool Registry entries, security policy, capability tokens, and Permission Guard requests. Zod / JSON Schema integration should become the runtime schema layer as package installation and API implementation mature.
