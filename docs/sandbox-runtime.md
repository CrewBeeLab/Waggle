# Sandbox Runtime

BeeLoop runners execute in governed RunnerWorkers; sandboxing is an isolation policy that can apply per tool/run/session/workspace/environment rather than always implying one new process per run. The default security posture for sandboxed execution is read-only root filesystem, no privilege escalation, no service account token, no host mounts, no Docker socket, no direct database/Redis/object-store access, and no arbitrary internet egress.

Allowed egress for sandboxed environments is limited to BeeLoop Control Plane, BeeLoop Model Gateway, and the configured Product Tool Provider endpoint from Product Integration/Product Boundary. All tool calls still pass through Tool Proxy and Permission Guard.
