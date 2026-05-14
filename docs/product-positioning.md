# BeeLoop Product Positioning v0.1

BeeLoop is CrewBeeLab's common Agent Harness for private-first Agent-native products. It loads Agent Packages, constrains them with capability tokens and Permission Guard decisions, runs them in a sandboxed runtime boundary, and records auditable traces for every meaningful Agent action.

## Final definition

BeeLoop turns Agents from uncontrolled automation actors into governed product capabilities. It does this through sandboxed execution, capability whitelists, tool registration, permission policy, controlled memory, package versioning, evals, release control, and audit logs.

## First product package

PlanBee is the first product using BeeLoop. BeeLoop runs PlanBeeAgent; PlanBee Web and PlanBee Backend remain responsible for business UI, business data, user confirmation, and final writes to PlanBee's database.

## First principles

- Agent is not the system administrator.
- Prompt constraints are guidance, not enforcement.
- Default deny beats default allow.
- Tool whitelist beats tool blacklist.
- User confirmation beats silent write.
- Proposal-based evolution beats self-modification.
- Audit replay beats opaque execution.

## Product boundaries

BeeLoop owns Agent execution, model routing, package/tool/policy contracts, capability tokens, permission decisions, sandbox assumptions, run traces, and infrastructure audit. It does not own product business data, PlanBee's frontend, PlanBee's business database, or final user-confirmed business writes.
