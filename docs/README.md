# Waggle Repository Docs

This directory owns Waggle implementation documentation: Control Plane APIs, runtime governance, storage, Tool Proxy, Permission Guard, observability, deployment, and current implementation status.

Each document in this directory should be readable on its own. Workspace-wide public-contract docs also exist in root `../../docs/` and `../../compatibility-matrix.md`; treat those as sibling views for SDK/Protocol readers, not prerequisites for understanding Waggle implementation docs.

- Source of public contracts: `packages/protocol`.
- Product positioning and MVP PRD: `../../docs/product-positioning.md` and `../../docs/mvp-prd.md`.
- MVP production plan: `../../docs/mvp-production-plan.md`.
- Public SDK surface: `../../docs/sdk-public-surface.md`.
- Contract-change process: `../../docs/contract-change-process.md`.
- Compatibility matrix and protocol SHA: `../../compatibility-matrix.md`.

Do not add local mirror copies of root product, PRD, SDK, or integration documents. Each retained file here should explain its own Waggle implementation surface without requiring a pointer document.
