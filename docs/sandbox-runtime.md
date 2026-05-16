# Sandbox Runtime

BeeLoop creates disposable per-run sandboxes. The production target is a Kubernetes Job managed by the Sandbox Manager.

## Required container security

- `automountServiceAccountToken: false`
- `runAsNonRoot: true`
- `readOnlyRootFilesystem: true`
- `allowPrivilegeEscalation: false`
- `capabilities.drop: ["ALL"]`
- `seccompProfile.type: RuntimeDefault`
- scratch is an `emptyDir` volume and is destroyed with the run

## Network policy

Allow only BeeLoop control plane, BeeLoop model gateway, and PlanBee internal tool endpoint. Deny PostgreSQL, Redis, MinIO admin, Kubernetes API, Docker socket, arbitrary internet egress, host LAN, and cloud metadata endpoints.

## Current source seam

`packages/core/src/sandbox/k8s-job-builder.ts` and `packages/core/src/sandbox/network-policy-builder.ts` now encode the SandboxSpecBuilder and NetworkPolicyBuilder contract plans. They mirror the Helm hardening invariants but do not yet create Kubernetes Jobs or NetworkPolicy resources at runtime.
