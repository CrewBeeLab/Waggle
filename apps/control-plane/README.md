# BeeLoop Control Plane

The Control Plane is the API boundary for Product Backends. It owns session/run creation, package loading, Product Integration/Product Boundary validation, RunPermissionBoundary compilation, sandbox/worker orchestration, event streaming, trace access, proposal review, and registry APIs.

This skeleton intentionally keeps business writes outside BeeLoop. Product Backends remain the owner of business object persistence, product confirmation, and deterministic execution.
