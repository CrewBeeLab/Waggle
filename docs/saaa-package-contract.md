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

## PlanBeeAgent seed

`packages/planbee-agent/agent.package.json` is the first package. It supports `todo_manager`, `decision_council`, and `docs_assistant` modes. Decision Council intentionally lacks Todo and ActionPlan tools.
