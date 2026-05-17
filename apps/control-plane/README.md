# BeeLoop Control Plane

The Control Plane is the API boundary for Product Backends. It owns run creation, package loading, Product Boundary validation, permission compilation, sandbox orchestration, event streaming, trace access, proposal review, and registry APIs.

This skeleton intentionally keeps business writes outside BeeLoop. Product Backends remain the owner of business object persistence, product confirmation, and deterministic execution.
