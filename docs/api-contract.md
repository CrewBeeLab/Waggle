# Control Plane API Contract

BeeLoop exposes product-facing and admin-facing APIs under `/beeloop/v1`. Product callers such as PlanBee Backend use the Run, Events, and Memory proposal APIs. Developer Console and admins use Packages, Tools, Proposals, Releases, Trace, and Audit APIs.

## Run API

```http
GET    /beeloop/v1/health
POST   /beeloop/v1/runs
GET    /beeloop/v1/runs/{runId}
POST   /beeloop/v1/runs/{runId}/cancel
GET    /beeloop/v1/runs/{runId}/events
GET    /beeloop/v1/runs/{runId}/trace
```

## Registry APIs

```http
GET    /beeloop/v1/packages
POST   /beeloop/v1/packages
GET    /beeloop/v1/packages/{packageId}
GET    /beeloop/v1/packages/{packageId}/versions
POST   /beeloop/v1/packages/{packageId}/versions
POST   /beeloop/v1/packages/{packageId}/versions/{version}/validate
POST   /beeloop/v1/packages/{packageId}/versions/{version}/release
POST   /beeloop/v1/packages/{packageId}/versions/{version}/rollback

GET    /beeloop/v1/tools
POST   /beeloop/v1/tools
GET    /beeloop/v1/tools/{toolName}
PATCH  /beeloop/v1/tools/{toolName}
POST   /beeloop/v1/tools/{toolName}/disable
GET    /beeloop/v1/tools/{toolName}/calls
```

## Memory and proposal APIs

```http
POST   /beeloop/v1/memory/recall
POST   /beeloop/v1/memory/propose-write
POST   /beeloop/v1/memory/propose-forget
GET    /beeloop/v1/memory/records
DELETE /beeloop/v1/memory/records/{memoryId}

GET    /beeloop/v1/proposals
POST   /beeloop/v1/proposals
GET    /beeloop/v1/proposals/{proposalId}
POST   /beeloop/v1/proposals/{proposalId}/approve
POST   /beeloop/v1/proposals/{proposalId}/reject
POST   /beeloop/v1/proposals/{proposalId}/run-evals

GET    /beeloop/v1/releases
GET    /beeloop/v1/releases/{releaseId}
POST   /beeloop/v1/releases/{releaseId}/rollback
```

## Trace and developer APIs

```http
GET    /beeloop/v1/runs/{runId}/tool-calls
GET    /beeloop/v1/runs/{runId}/permission-decisions
GET    /beeloop/v1/runs/{runId}/memory-events

GET    /beeloop/v1/dev/runtime-adapters
GET    /beeloop/v1/dev/schema-contracts
```

## Product boundary

PlanBee Web must not call BeeLoop internal tool APIs directly. PlanBee Web talks to PlanBee Backend; PlanBee Backend creates runs and receives callbacks.
