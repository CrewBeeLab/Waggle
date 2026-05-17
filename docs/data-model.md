# Data Model

BeeLoop stores Agent infrastructure state, not product business objects. Product Backends own business entities, business authorization, user confirmation, business events, and deterministic writes.

BeeLoop-owned tables are limited to session/run/package/tool/product-integration/product-boundary metadata, trace, audit, optional capability-token carrier metadata, RunnerWorker/environment/sandbox metadata, memory records, proposals, evals, releases, and model provider config metadata. Product business data may appear only as redacted summaries, refs, or policy-approved trace payload summaries.
