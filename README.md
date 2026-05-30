# Waggle Dev Workspace

This root is the same-root development workspace for two sibling projects:

- `waggle/`: Waggle Control Plane, Core, Runtime adapters, Runner, Dev Console, deployment, and existing implementation.
- `wagge-ai-sdk/`: local working directory for the independent `CrewBeeLab/waggle-ai-sdk` repository and npm package `@waggle-ai/sdk`.

The workspace rule is: **Waggle implements the protocol; the SDK wraps the protocol; the protocol is the only stable bridge between them.**

This root is not a replacement for either product repository. It carries workspace coordination files, scripts, compatibility metadata, and coding-agent rules.

## Common commands

```bash
pnpm status
pnpm verify:deps
pnpm test:contract
pnpm --dir waggle check
pnpm --dir wagge-ai-sdk check
```

See `docs/waggle-dev-workspace-design.md` for the full workspace design.
