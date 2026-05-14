# PlanBee Integration Boundary

PlanBee is the first business product on BeeLoop. The integration must keep infrastructure and business ownership separate.

## Ownership matrix

| Area | Owner |
| --- | --- |
| Todo / Doc / Chat / ActionPlan data | PlanBee Backend |
| Frontend pages and ordinary-user interaction | PlanBee Web |
| PlanBeeAgent run lifecycle | BeeLoop |
| Model calls | BeeLoop Model Gateway |
| Tool call authorization | BeeLoop Permission Guard |
| Business tool implementation | PlanBee Internal Tool API |
| User confirmation and final writes | PlanBee Backend |
| Agent run trace | BeeLoop |
| Business audit | PlanBee plus BeeLoop infrastructure audit |

## PlanBeeAgent modes

- `todo_manager`: may search context, build candidates, check duplicates, and create ActionPlan proposals. It does not directly write Todo rows.
- `decision_council`: may discuss decisions and draft documents. It cannot call Todo or ActionPlan tools.
- `docs_assistant`: may draft Markdown material from chat and emit cards. It cannot write final docs without PlanBee confirmation.

## Callback/card model

BeeLoop should emit structured events and cards to PlanBee. PlanBee decides how to render cards, ask for confirmation, execute ActionPlans, and persist business state.
