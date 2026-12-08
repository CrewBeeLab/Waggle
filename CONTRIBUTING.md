# Contributing to Waggle

Thank you for your interest in contributing to **Waggle**!

## Ways to Contribute

1. **Product Provider & AgentPackage examples** under `examples/` demonstrating real software-product capability surfaces and confirmation flows.
2. **Documentation & operational guides** under `docs/` (`user-guides/`, `package/`, `development/`).
3. **Core governance, storage, or runtime adapter fixes** — please open an issue first to align on protocol boundaries before implementing non-trivial changes.

## Local Verification Gate

Before submitting a Pull Request, ensure the full repository check passes (Node.js `>=24` and `corepack pnpm@11.1.2`):

```bash
corepack pnpm check
```

Public protocol modifications must also pass `corepack pnpm verify:sdk-drift` and preserve the formal `RunPermissionBoundary` / `RunProviderSurface` / `Tool Proxy` architecture invariants.

## Developer Certificate of Origin (DCO)

By submitting a Pull Request, you certify under the [Developer Certificate of Origin (DCO 1.1)](https://developercertificate.org/) that you have the right to submit the contribution under the repository's [Apache License 2.0](LICENSE).
