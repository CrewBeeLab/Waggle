# Security Boundaries

BeeLoop is safe only if the Agent cannot cross infrastructure and product boundaries even when prompted to do so. The constraints are encoded in `config/security.policy.v0.5.json`, `config/product-integration.sample.v0.5.json`, `config/product-boundary.sample.v0.5.json`, sample package manifests, Permission Guard, Tool Registry validation, diagnostics, and tests.

Agents cannot use host filesystem, shell, database, Redis, object store, Kubernetes, Docker, model provider keys, package mutation, policy mutation, Product Integration/Product Boundary mutation, or arbitrary network tools. Business writes remain Product Backend operations after product-side confirmation.
