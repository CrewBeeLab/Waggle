# Sandbox Runtime

BeeLoop runners execute in per-run disposable sandboxes. The default security posture is read-only root filesystem, no privilege escalation, no service account token, no host mounts, no Docker socket, no direct database/Redis/object-store access, and no arbitrary internet egress.

Allowed egress is limited to BeeLoop Control Plane, BeeLoop Model Gateway, and the configured Product Tool Provider endpoint from Product Boundary. All tool calls still pass through Tool Proxy and Permission Guard.
