# Deployment

BeeLoop uses K3s/Kubernetes and Helm as its private deployment baseline. Workloads include Control Plane, runner Job template, Developer Console, Postgres, Redis, and observability components.

Runtime defaults are security-first: long-running RunnerWorkers by default, sandbox policy where required, read-only root filesystem for sandboxed workers, no service account token, all Linux capabilities dropped, restricted network policy, default-deny permissions, required RunPermissionBoundary, signed package requirement, and required Product Integration/Product Boundary.
