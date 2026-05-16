# SaaA Package Contract

A BeeLoop SaaA package is not a single prompt file. It is a governed bundle:

```text
Agent Profile
+ Prompt Bundle
+ Tool Manifest
+ Permission Policy
+ Confirmation Policy
+ Memory Scope
+ UI Card Schema
+ Evals
+ Examples
```

## Required release evidence

Every released package version must have hashes for manifest, prompt, tool schema, permission policy, card schema, and memory scope. Release requires eval results, approval record, release note, and rollback target.

The SDK `AgentPackageVersion` type now reserves `productId` and `evalHash` in addition to manifest/prompt/tool/policy/card/memory hashes. This aligns the type contract with the v0.3 release evidence model; repository-backed release validation is still a future implementation milestone.

## PlanBeeAgent seed

`examples/planbee-agent/agent.package.json` is the first local example package. It supports `todo_manager`, `decision_council`, and `docs_assistant` modes. Decision Council intentionally lacks Todo and ActionPlan tools. Long term, product-specific packages such as PlanBeeAgent can live in the product repository and be loaded by BeeLoop through the package registry contract.
