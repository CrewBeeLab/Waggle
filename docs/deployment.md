# Deployment

BeeLoop uses K3s/Kubernetes and Helm as its private deployment baseline. Workloads include Control Plane, runner Job template, Developer Console, Postgres, Redis, and observability components.

Runtime defaults are security-first: per-run sandbox, read-only root filesystem, no service account token, all Linux capabilities dropped, restricted network policy, default-deny permissions, required capability token, signed package requirement, and required Product Boundary.
