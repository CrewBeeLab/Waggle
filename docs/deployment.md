# Deployment Baseline

BeeLoop deploys with PlanBee in K3s/Kubernetes using Helm.

```text
namespace: beeloop
  beeloop-control-plane
  beeloop-dev-console
  beeloop-model-gateway
  beeloop-runner-job-template
  beeloop-postgres
  beeloop-redis
  otel-collector
```

The Helm chart baseline lives in `charts/beeloop`. It encodes the sandbox defaults from the architecture: per-run job, read-only root filesystem, privilege escalation disabled, service account token disabled, restricted egress, and TTL cleanup.
