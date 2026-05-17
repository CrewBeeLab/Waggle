# Architecture

BeeLoop is a product-agnostic Agent Harness / Agent Control Plane. Product UI and Product Backend create runs and receive callbacks; BeeLoop validates Agent Package, Product Boundary, Tool Registry, permissions, capability token, sandbox, runtime adapter, trace, audit, eval, proposal, and release contracts.

Core package boundaries remain small: `packages/sdk`, `packages/core`, and `packages/runtime-pi`. Product-specific Agent Packages and Tool Providers live outside BeeLoop core and are represented locally only by sample/template/mock fixtures.
