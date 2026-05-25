# Engineering Framework

BeeLoop is TypeScript-first, schema-first, contract-first, and policy-first.

## Source and runtime boundary

- Core source code is TypeScript.
- Runtime execution uses compiled JavaScript output under root `dist/` and package-local `dist/` directories.
- Tests and diagnostics import compiled artifacts to avoid relying on Node.js TypeScript type stripping.
- JavaScript is allowed for small repository scripts and tests, but not for BeeLoop core modules under `packages/core/src` such as Permission Guard, RunPermissionBoundary, Tool Registry, Package Registry, Runtime, Memory, Trace, Sandbox, or Product Adapter contracts.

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
5. build emits and verifies the BeeLoop v0.7 positioning-aligned contract manifest.

The build manifest rules live in `scripts/build-manifest-contract.mjs`; workspace file and hash access lives in `scripts/build-contract-files.mjs`; command scripts such as `build.mjs` and `verify-build.mjs` only orchestrate those boundaries.

## TypeScript strictness

The base compiler configuration enables strict checks including `strict`, `noImplicitAny`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `useUnknownInCatchVariables`, and `verbatimModuleSyntax`.

## Architecture optimization contract

BeeLoop engineering changes must improve clarity without turning the repository into an architecture showcase. The default posture is functional equivalence, minimal necessary structure, and verifiable boundaries.

### Cohesion and responsibility boundaries

- Keep contract rules separate from host adapters. For example, build manifest construction and verification rules live in `scripts/build-manifest-contract.mjs`, while workspace file loading, manifest read/write, and hashing live in `scripts/build-contract-files.mjs`.
- Command scripts should orchestrate stable operations; they should not duplicate domain rules. `build.mjs` and `verify-build.mjs` are expected to remain thin entrypoints.
- A module should have one primary reason to change. If a file changes for both contract semantics and filesystem mechanics, split the responsibilities before adding behavior.

### Coupling and knowledge boundaries

- Rule modules should depend on plain data and explicit collaborators, not on process state, filesystem paths, or command-line side effects.
- Adapter modules may know about paths, files, hashes, process output, or host runtime details, but should not own BeeLoop contract semantics.
- Public entrypoints should stay canonical after internal files are reorganized; do not add old aliases for removed concepts.

### Naming and file placement

- Prefer domain names over generic names: use `build-manifest-contract` and `build-contract-files`, not `utils`, `helpers`, or `common`.
- File names must state the stable responsibility: contract rule, filesystem adapter, command entrypoint, or regression test.
- Avoid naming a module after an implementation detail unless that detail is the module boundary, such as `files` for filesystem-backed build contract access.

### Minimalism and extension

- Do not introduce a new abstraction unless it removes real duplication, isolates a real boundary, or improves verification.
- Do not prebuild plugin systems, service layers, or framework-style hierarchies without at least one concrete extension pressure.
- Prefer pure functions for contract rules. They are easier to test, reuse, and verify without mocking host state.

### Verification as architecture

- Build artifacts that encode release or security contracts must be generated and then verified against source inventory and hashes.
- Any refactor of contract generation must include regression coverage for both the valid path and at least one stale/tampered artifact path.
- `npm run check` is the minimum closure gate for framework changes: diagnostics, tests, typecheck, build, and build verification must all pass.

## Runtime validation stance

TypeScript protects development-time contracts; it does not replace runtime validation. BeeLoop still validates external JSON contracts for Agent Package manifests, Product Integration manifests, Tool Registry entries, security policy, required RunPermissionBoundaries, and Permission Guard requests. `packages/sdk` now declares both JSON Schema contracts and an initial Zod runtime schema seam for RunRequest, RunPermissionBoundary, and ReleaseRequest; full OpenAPI/Product SDK generation remains a future milestone.
