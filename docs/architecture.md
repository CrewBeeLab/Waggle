# Architecture

BeeLoop is a product-native governed Agent Harness / Agent Control Plane. Product UI and Product Backend create sessions/runs and receive callbacks; BeeLoop validates AgentPackage, ProductIntegration, Tool Registry, required RunPermissionBoundary, sandbox policy, runtime adapter, trace, audit, eval, proposal, and release contracts.

Core package boundaries remain small: `packages/sdk`, `packages/core`, and `packages/runtime-pi`. Product-specific Agent Packages and Tool Providers live outside BeeLoop core and are represented locally only by sample/template/mock fixtures.
