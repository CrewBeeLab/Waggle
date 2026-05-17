# API Contract

BeeLoop exposes product-facing and admin-facing APIs under `/beeloop/v1`. Core API groups are runs, packages, tools, product boundaries, memory, traces, proposals, releases, and developer diagnostics.

Product callers create runs through Run API and receive idempotent callbacks through their Product Callback endpoint. Product tools are never called directly by runtime adapters; Tool Proxy calls the Product Tool Provider only after Product Boundary and Permission Guard approval.
