# Architecture

BeeLoop is a product-agnostic Agent Harness / Agent Control Plane. Product UI and Product Backend create sessions/runs and receive callbacks; BeeLoop validates single-entry AgentPackage, ProductIntegration/Product Boundary, Tool Registry, RunPermissionBoundary, optional capability-token carrier, sandbox policy, runtime adapter, trace, audit, eval, proposal, and release contracts.

Core package boundaries remain small: `packages/sdk`, `packages/core`, and `packages/runtime-pi`. Product-specific Agent Packages and Tool Providers live outside BeeLoop core and are represented locally only by sample/template/mock fixtures.
