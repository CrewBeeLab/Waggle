# BeeLoop Control Plane

The Control Plane is the API boundary for product callers such as PlanBee Backend. It owns run creation, package loading, permission compilation, sandbox orchestration, event streaming, trace access, proposal review, and registry APIs.

This skeleton intentionally keeps business writes outside BeeLoop. PlanBee Backend remains the owner of Todo, Doc, Chat, ActionPlan persistence and deterministic execution.
