# Waggle Documentation

This directory is organized into two audiences:

- [User and Operations Guides](./user-guides/README.md): build, package, deployment, Desktop local usage, Linux server operations, and model configuration.
- [Development Documentation](./development/README.md): architecture, product/engineering design, implementation plans, protocol/API contracts, storage architecture, runtime design, and testing strategy.

Workspace-wide product and public-contract documents may also exist outside this repository directory. Treat those as sibling views for product, SDK, and protocol readers, not as replacements for the Waggle implementation docs here.

## Start here

| Need | Document |
| --- | --- |
| Full CI/CD, package, database, development/release guide | [user-guides/cicd.md](./user-guides/cicd.md) |
| Deploy Waggle on a Linux server with Docker Compose | [user-guides/linux-server-build-deploy.md](./user-guides/linux-server-build-deploy.md) |
| Build and run Waggle on Windows Desktop | [user-guides/windows-desktop-build-deploy.md](./user-guides/windows-desktop-build-deploy.md) |
| Configure LLM provider/model/API key | [user-guides/model-configuration.md](./user-guides/model-configuration.md) |
| Understand the deployment tracks | [user-guides/deployment.md](./user-guides/deployment.md) |
| Understand implementation architecture | [development/architecture.md](./development/architecture.md) |
| Understand storage capability levels | [development/storage-profile-architecture.md](./development/storage-profile-architecture.md) |

## Repository documentation rules

- Source of public contracts: `packages/protocol`.
- Do not reintroduce local mirror copies of root product, PRD, SDK, or integration documents.
- Keep operator/user documents under `docs/user-guides/`.
- Keep design, plans, architecture, and implementation documents under `docs/development/`.
- Secrets must be documented as references or environment variables; never include real API keys or tokens.
