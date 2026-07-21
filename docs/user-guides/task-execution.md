# Task Execution by CLI or HTTP

This guide shows how to submit and execute a Waggle task from the command line or by direct HTTP calls. It assumes a running Control Plane at `http://127.0.0.1:8787`.

Use this guide when you want to verify that Waggle can create an AgentRun, drive the runtime loop, call tools through the Tool Proxy, stream events, and inspect evidence.

## Before you start

Check that the Control Plane is reachable:

```bash
curl http://127.0.0.1:8787/waggle/v1/health
curl http://127.0.0.1:8787/waggle/v1/doctor
curl http://127.0.0.1:8787/waggle/v1/compatibility
```

Configure model credentials before running model-backed tasks. The recommended options are documented in [model-configuration.md](./model-configuration.md):

- environment references such as `ZAI_API_KEY`;
- CLI or Desktop local auth fallback written by `waggle connect`;
- per-run `modelRequest.credential.inline_api_key` with `persist=false` for local interactive clients.

Never put real provider keys in git, docs, run metadata, or shell history examples.

## CLI Path

The CLI is HTTP-first. Local mode targets a localhost Control Plane sidecar or an existing Control Plane URL.

### Configure a provider

Use an environment variable reference:

```bash
export ZAI_API_KEY="..."
waggle connect zai --env ZAI_API_KEY --base-url https://open.bigmodel.cn/api/coding/paas/v4
```

Or store a local auth fallback without committing the raw key:

```bash
waggle connect zai --api-key-file ./zai-api-key.txt --base-url https://open.bigmodel.cn/api/coding/paas/v4
```

### Create or open a project

For a local folder project:

```bash
waggle project open . --template desktop-default --server http://127.0.0.1:8787
```

For an existing project:

```bash
waggle project list --server http://127.0.0.1:8787
```

Then pass `--project-id <projectId>` in later commands.

### Run a task

`waggle run` creates the run, executes it by default, and watches events over SSE unless `--stream polling` is requested.

```bash
waggle run "Say hello from Waggle and include the current project name." \
  --package waggle.default-assistant \
  --server http://127.0.0.1:8787 \
  --trace \
  --permission
```

Useful flags:

| Flag | Purpose |
| --- | --- |
| `--project <path>` | Resolve or create a Project for a local folder. |
| `--project-id <projectId>` | Use an existing Project. |
| `--package <agentPackageId>` | Select the AgentPackage. Required unless configured through `WAGGLE_AGENT_PACKAGE_ID` or CLI defaults. |
| `--stream sse\|polling` | Select event streaming mode. |
| `--format text\|json\|ndjson` | Control output shape. |
| `--no-execute` | Only create the run; execute it later with HTTP or another client. |
| `--non-interactive` | Stop instead of prompting when a confirmation is required. |
| `--auto-deny` | Deny pending confirmations automatically. |

Read a run after creation:

```bash
waggle run status <runId> --server http://127.0.0.1:8787
waggle run watch <runId> --server http://127.0.0.1:8787
waggle trace <runId> --server http://127.0.0.1:8787
waggle evidence <runId> --server http://127.0.0.1:8787
waggle permission <runId> --server http://127.0.0.1:8787
```

Approve or deny a pending confirmation:

```bash
waggle confirm <runId> --confirmation <confirmationId> --decision approve --server http://127.0.0.1:8787
```

## HTTP Path

The canonical public flow is Project-first:

1. Create or upsert a Project.
2. Create a run with `POST /waggle/v1/projects/:projectId/runs`.
3. Execute it with `POST /waggle/v1/runs/:runId/execute`.
4. Watch events or read evidence.

### Create a Direct Mode project

```bash
curl -sS -X POST http://127.0.0.1:8787/waggle/v1/projects \
  -H "Content-Type: application/json" \
  -d '{
    "displayName": "CLI HTTP Smoke",
    "templateId": "desktop-default",
    "metadata": {
      "labels": ["desktop", "managed-workspace"]
    },
    "filesystem": {
      "driver": "managed_workspace",
      "placement": "server_managed",
      "accessMode": "staged_write",
      "shellMode": "ask"
    },
    "policy": {
      "memorySharing": "within_project",
      "artifactSharing": "within_project",
      "defaultAccessMode": "staged_write",
      "confirmation": {
        "defaultDecision": "ask",
        "destructiveWrite": "ask",
        "shellCommand": "ask",
        "businessEffect": "ask"
      },
      "capabilities": {
        "filesystem": "staged_write",
        "shell": "ask",
        "network": "deny"
      }
    }
  }'
```

PowerShell:

```powershell
$projectBody = @{
  displayName = "CLI HTTP Smoke"
  templateId = "desktop-default"
  metadata = @{ labels = @("desktop", "managed-workspace") }
  filesystem = @{
    driver = "managed_workspace"
    placement = "server_managed"
    accessMode = "staged_write"
    shellMode = "ask"
  }
  policy = @{
    memorySharing = "within_project"
    artifactSharing = "within_project"
    defaultAccessMode = "staged_write"
    confirmation = @{
      defaultDecision = "ask"
      destructiveWrite = "ask"
      shellCommand = "ask"
      businessEffect = "ask"
    }
    capabilities = @{
      filesystem = "staged_write"
      shell = "ask"
      network = "deny"
    }
  }
} | ConvertTo-Json -Depth 8

$project = Invoke-RestMethod -Method Post `
  -Uri "http://127.0.0.1:8787/waggle/v1/projects" `
  -ContentType "application/json" `
  -Body $projectBody

$projectId = $project.project.projectId
```

For idempotent external/product integration setup, use `POST /waggle/v1/projects:upsert` with an `externalRef`.

### Create a run

```bash
PROJECT_ID="prj_..."

curl -sS -X POST "http://127.0.0.1:8787/waggle/v1/projects/${PROJECT_ID}/runs" \
  -H "Content-Type: application/json" \
  -d '{
    "agentPackageId": "waggle.default-assistant",
    "actorRef": "user:local",
    "input": {
      "task": "Run a short Waggle smoke task and summarize the result.",
      "surface": "http-example",
      "mode": "direct"
    },
    "runOptions": {
      "idempotencyKey": "http-example-001"
    },
    "modelRequest": {
      "providerId": "zai",
      "modelId": "glm-5.2",
      "baseUrl": "https://open.bigmodel.cn/api/coding/paas/v4",
      "credential": {
        "type": "env_ref",
        "envKey": "ZAI_API_KEY"
      }
    }
  }'
```

PowerShell:

```powershell
$runBody = @{
  agentPackageId = "waggle.default-assistant"
  actorRef = "user:local"
  input = @{
    task = "Run a short Waggle smoke task and summarize the result."
    surface = "http-example"
    mode = "direct"
  }
  runOptions = @{
    idempotencyKey = "http-example-001"
  }
  modelRequest = @{
    providerId = "zai"
    modelId = "glm-5.2"
    baseUrl = "https://open.bigmodel.cn/api/coding/paas/v4"
    credential = @{
      type = "env_ref"
      envKey = "ZAI_API_KEY"
    }
  }
} | ConvertTo-Json -Depth 8

$run = Invoke-RestMethod -Method Post `
  -Uri "http://127.0.0.1:8787/waggle/v1/projects/$projectId/runs" `
  -ContentType "application/json" `
  -Body $runBody

$runId = $run.runId
```

Notes:

- `agentPackageId` may be omitted only when the Project has a default package binding or the server can resolve a built-in low-risk default.
- `agentId` is optional; if provided, it must be runnable from run requests.
- `modelRequest.credential.type = "env_ref"` means the Control Plane process must have the named environment variable.
- For interactive local clients, `credential.type = "inline_api_key"` must use `persist=false`; the Control Plane turns it into a run-scoped secret reference and redacts public evidence.

### Execute the run

```bash
curl -sS -X POST "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/execute" \
  -H "Content-Type: application/json" \
  -d '{
    "workerId": "manual_http_worker",
    "poolId": "manual_http_pool"
  }'
```

PowerShell:

```powershell
$execute = Invoke-RestMethod -Method Post `
  -Uri "http://127.0.0.1:8787/waggle/v1/runs/$runId/execute" `
  -ContentType "application/json" `
  -Body (@{ workerId = "manual_http_worker"; poolId = "manual_http_pool" } | ConvertTo-Json)
```

`/execute` is the Control Plane-owned trigger. It drives the PI/OpenCode-style agent loop to terminal, routes every tool through Waggle Tool Proxy and RunPermissionBoundary, and writes trace/audit/evidence records.

The Control Plane also owns terminal convergence. The Project hard deadline defaults to 900 seconds, while 120 seconds without a durably persisted runtime event expires the Run even if a provider stream or adapter never returns. An explicit `waiting_for_confirmation` state is exempt from the progress deadline but remains subject to the Project hard deadline. During execution Waggle renews the worker lease; after a process loss, an expired lease is recovered as `run.expired`. Provider/socket exceptions become retryable `run.failed` records. In each case, query Run detail, Session runs/summary, event replay, and evidence for the same canonical terminal state; partial output remains available.

### Watch events

Replay events:

```bash
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/events?includeDeveloperEvents=true"
```

Open an SSE stream:

```bash
curl -N "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/events/stream"
```

Resume from a sequence number:

```bash
curl -N -H "Last-Event-ID: 12" "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/events/stream"
```

### Inspect result and evidence

```bash
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/trace"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/tool-calls"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/permission-decisions"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/run-permission-boundary"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/evidence"
```

### Confirm a pending action

Some tools return a confirmation request instead of executing immediately. Read pending confirmations:

```bash
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/confirmations"
```

For a Waggle-owned tool permission such as a Direct Mode shell ask, the Control Plane persists `confirmation.required`, changes the Run to `waiting_for_confirmation`, and keeps the original tool invocation suspended. The original `POST /runs/:runId/execute` request completes only after a decision, cancellation, or timeout. A UI may therefore keep that request in the background while another connection watches events and submits the decision.

Approve or deny one confirmation:

```bash
curl -sS -X POST "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/confirmations/${CONFIRMATION_ID}/decide" \
  -H "Content-Type: application/json" \
  -d '{
    "decision": "confirmed",
    "confirmedBy": "user:local"
  }'
```

The legacy CLI wording `approve|deny` maps to the confirmation API decisions used by the Control Plane. For direct HTTP calls, use `confirmed`, `rejected`, `edited`, or `expired`.

`confirmed` resumes the same Run and executes the original tool call once. `rejected` resumes the agent loop with a denied tool result and does not execute the action. Repeating the same decision is idempotent; attempting a conflicting second decision returns `409 confirmation_already_decided`. After reconnecting, rebuild the approval UI from `/confirmations` and `/events`; do not submit a new Run or tool call for the pending action.

For `workspace.patch` and `workspace.revert` under `staged_write`, review the immutable diff snapshot before confirming. Read the confirmation's `diffRef.diffId`, then load both the summary and each file:

```bash
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/diffs/${DIFF_ID}"
curl -sS "http://127.0.0.1:8787/waggle/v1/runs/${RUN_ID}/diffs/${DIFF_ID}/files/${FILE_PATH}"
```

The summary includes file status, line counts, hashes, and `contentAvailability`. The file route returns bounded before/after content for reviewable text changes. Secret paths fail closed; binary and oversized content return explicit unavailable metadata. Keep approval disabled unless every changed file is `available`: the server returns `409 DIFF_NOT_READY` otherwise. `confirmed` applies the exact reviewed snapshot after verifying the current before-hashes; `rejected` leaves the workspace unchanged. Replay returns the same `diffId` and `snapshotHash`.

`workspace.patch.patchText` accepts standard unified diff syntax (preferred), including `--- a/path`, `+++ b/path`, and one or more `@@` hunks. The legacy `*** Begin Patch` envelope remains supported for compatibility. Invalid or empty patches and hunks that do not apply are terminal tool failures or denials: they never produce a succeeded ToolCall. The model receives an error result with `isError=true`, and `/tool-calls`, RunEvent replay, and Evidence report the same outcome.

## Common Failures

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `401` from the model provider | Provider key is missing, expired, or not visible to the Control Plane process. | Reconfigure with `waggle connect`, set the env var inside the running container/process, or pass a run-scoped inline credential with `persist=false`. |
| `run.failed` with `category=quota` | The provider account has no usable balance or package; `providerCode` may be `1113`. | Fix the account behind that Connection; do not silently switch Connections. |
| `category=rate_limit/connection/timeout` with `retryable=true` | Throttling, temporary regional endpoint failure, or timeout. | Retry the same explicit Connection with backoff; use `model:endpoint-smoke` to separate HTTP/auth from connection failure. |
| `category=invalid_response/adapter` | The provider response is incompatible or the RuntimeAdapter failed. | Inspect server diagnostics and provider kind/model configuration before retrying. |
| `workspace_shell_requires_local_filesystem` | The workspace lacks a concrete local/managed filesystem root. | Use `desktop-default` or bind filesystem with `managed_workspace` / `process_local` and verify `/projects/:id/filesystem`. |
| `shell_policy_default_deny` | The Project or filesystem binding has shell mode `deny`. | For Direct Mode, use `templateId: "desktop-default"` or bind filesystem with `shellMode: "ask"` or `allow`. |
| `tool.call.denied` | RunPermissionBoundary or AgentPackage policy does not allow the tool. | Check `/run-permission-boundary`, `/permission-decisions`, and AgentPackage allowed tools. |
| Run stays queued | No worker executed it, or only `--no-execute` was used. | Call `POST /waggle/v1/runs/:runId/execute`, run `waggle run watch`, or start a worker that calls `/workers/:workerId/execute-next`. |
| Events are incomplete in the UI | Client missed SSE frames or opened after completion. | Replay `/events?afterSequence=<n>` or read `/trace` and `/evidence`. |
| Run stopped emitting events | Provider stream, adapter, or worker stopped making progress. | Wait for the 120-second progress watchdog, then inspect Run detail and `/evidence`; the canonical result will be retryable `expired` or `failed`. |

Use the consistent `code/category/retryable` fields from Run detail, Events, and Trace/Evidence for recovery. `message/reason` is canonical safe text and never contains the raw provider response body.

## Choosing CLI, HTTP, or SDK

| Surface | Use when |
| --- | --- |
| CLI | Local developer smoke tests, one-off tasks, diagnostics, and interactive Direct Mode. |
| HTTP | Product backend integration, language-agnostic automation, curl/PowerShell diagnostics, and explicit create/execute/watch flows. |
| `@crewbeelab/waggle-sdk` | TypeScript/JavaScript clients that want typed HTTP methods, event reducers, and Provider helper utilities. |

The client submits tasks and displays events. The Control Plane owns execution, tool governance, confirmation, and evidence.
