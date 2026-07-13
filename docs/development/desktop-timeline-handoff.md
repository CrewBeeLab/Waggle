# Waggle Core / SDK Streaming Timeline Handoff for Desktop

## Purpose

This document is the Desktop implementation handoff for the latest Waggle Core and `@crewbeelab/waggle-sdk` timeline iteration.

Desktop should now treat **public RunEvent** as the execution fact stream, **ToolCallPublicView** as the safe tool display surface, and the SDK `view` reducers/controllers as the framework-agnostic timeline view-model layer.

Desktop must not build the default conversation timeline from raw `TraceEvent`.

## Implementation status

Implemented in Waggle Core / Control Plane:

- Public RunEvent v1.1-compatible envelope fields: `eventId`, `projectId`, `source`, `redactionLevel`, `correlation`, `schemaVersion`.
- Product-safe mapping from trace/workspace operations into public RunEvents.
- Safe `ToolCallPublicView` generation for `tool.call.*` events.
- Public events exclude raw tool `input`, `args`, and `output` payloads.
- Event replay with `fromSequence`, `limit`, `visibility`, and `includeDeveloperEvents` filters.
- SSE replay with `Last-Event-ID`, `fromSequence`, typed event names, and legacy `event: run.event` compatibility.
- Tool public view / preview endpoints.
- Developer raw-output endpoint.
- Diff summary endpoints.
- Diff-ready approval guard for file modifications.

Implemented in `@crewbeelab/waggle-sdk`:

- RunEvent parser and validators for v1.1-compatible envelopes.
- `OrderedRunEventQueue` for sequence ordering, duplicate suppression, and gap handling.
- Timeline segment model and `reduceTimelineEvent()`.
- `AssistantTextStreamBuffer` and frame flush scheduler helpers.
- Tool view helpers including `buildToolSegmentView()`.
- `RunLoopStripViewState` and `reduceRunLoopStripEvent()`.
- `createRunTimelineController()` as a framework-agnostic orchestration helper.
- Client methods for event filters, tool public view/output, raw dev output, and diffs.

## Public RunEvent model

Desktop should assume each public RunEvent has the following operational fields:

```ts
interface RunEvent {
  id: string;
  eventId?: string;
  runId: string;
  sessionId: string;
  projectId?: string;
  sequence: number;
  type: string;
  timestamp: string;
  source?: "control_plane" | "runtime" | "model" | "tool_proxy" | "workspace_guard" | "provider" | "user" | "system";
  visibility: "user" | "product" | "developer" | "dev_console" | "audit" | "internal";
  redactionLevel?: "none" | "partial" | "full";
  correlation?: {
    messageId?: string;
    messagePartId?: string;
    toolCallId?: string;
    permissionDecisionId?: string;
    confirmationId?: string;
    workspaceOperationId?: string;
    diffId?: string;
    artifactId?: string;
    proposalId?: string;
    runProviderSurfaceId?: string;
    runPermissionBoundaryId?: string;
  };
  payload: Record<string, unknown>;
  schemaVersion?: "waggle.run_event.v1.1" | string;
}
```

Default user-facing Desktop timeline should consume only `user` / `product` events. Developer events are opt-in through `includeDeveloperEvents=true` or an explicit `visibility` query. `audit` and `internal` events are not default timeline input.

Timeline-relevant event types include:

- `message.part.started`
- `message.part.delta`
- `message.part.completed`
- `message.delta` / `message.completed` for legacy compatibility
- `tool.call.started`
- `tool.call.input.available`
- `tool.call.output.delta`
- `tool.call.completed`
- `tool.call.failed`
- `tool.call.denied`
- `confirmation.required` / `confirmation.requested`
- `confirmation.resolved` / `confirmation.recorded`
- `workspace.operation.recorded`
- `diff.created`
- `artifact.created`
- `run.succeeded`
- `run.failed`
- `run.cancelled`
- `run.expired`

Tool terminal state is authoritative from the event type and `publicView.status`. In particular, `shell.exec` spawn errors, invalid working directories, timeouts, signal termination, and non-zero exits publish `tool.call.failed`; exit code zero publishes `tool.call.completed` even when stderr is non-empty. Desktop and SDK reducers must not infer failure from stderr, stdout, preview text, or the presence of an exit code.

## Core HTTP / SSE APIs Desktop should use

### Replay events

```http
GET /waggle/v1/runs/{runId}/events?fromSequence={n}&limit={n}
GET /waggle/v1/runs/{runId}/events?fromSequence={n}&includeDeveloperEvents=true
GET /waggle/v1/runs/{runId}/events?visibility=developer
```

Use this for polling fallback and gap recovery.

### Stream events

```http
GET /waggle/v1/runs/{runId}/events:stream?fromSequence={n}&eventName=typed
GET /waggle/v1/runs/{runId}/events/stream?fromSequence={n}&eventName=typed
```

SSE behavior:

- `id` is `RunEvent.sequence`.
- Default `event` is `RunEvent.type`.
- `data` is the RunEvent JSON envelope.
- Client reconnects with `Last-Event-ID`.
- For old consumers, `eventName=legacy` returns `event: run.event`.

`RunEvent.sequence` is assigned once in the persisted event log and is immutable. A later-projected event always receives a sequence greater than every event already published for the Run, even when its source timestamp is older. Polling, `fromSequence`, and SSE reconnect therefore expose the same stable `(eventId, sequence)` mapping; clients must not reorder cursor authority by timestamp.

### Tool public view and output

```http
GET /waggle/v1/runs/{runId}/tool-calls
GET /waggle/v1/runs/{runId}/tool-calls/{toolCallId}
GET /waggle/v1/runs/{runId}/tool-calls/{toolCallId}/output?view=preview
GET /waggle/v1/dev/runs/{runId}/tool-calls/{toolCallId}/raw-output
```

Rules:

- Default Desktop UI should use `ToolCallPublicView` only.
- `/output?view=preview` returns preview/public view information.
- `/output?view=raw` on the public route returns `403`.
- `/dev/.../raw-output` is only for Developer Mode / Dev Console.

### Diff

```http
GET /waggle/v1/runs/{runId}/diffs/{diffId}
GET /waggle/v1/runs/{runId}/diffs/{diffId}/files/{path}
```

Use these for Review Diff experiences linked from `diff.created` and `confirmation.required` events.

## SDK APIs Desktop should use

### Timeline controller path

Use this path for the first Desktop integration unless there is a specific reason to wire the queue/reducer manually.

```ts
import { createWaggleClient } from "@crewbeelab/waggle-sdk/client";
import { createRunTimelineController } from "@crewbeelab/waggle-sdk/view";

const client = createWaggleClient({
  baseUrl: waggleBaseUrl,
  auth: { type: "bearer", token }
});

const controller = createRunTimelineController({
  client,
  runId,
  fromSequence: 0,
  streamBufferOptions: {
    minCharsCjk: 8,
    minCharsLatin: 20,
    maxDelayMs: 50,
    punctuationFlush: true
  }
});

const unsubscribe = controller.subscribe((timeline) => {
  const segments = timeline.orderedSegmentIds.map((id) => timeline.segmentsById[id]);
  renderConversationTimeline(segments);
});

await controller.start();
```

Controller pipeline:

```text
client.runs.events(runId, { fromSequence })
  -> OrderedRunEventQueue
  -> reduceTimelineEvent
  -> subscribe(listener)
```

The controller is framework-agnostic. React state, Zustand, or another Desktop store should only subscribe and render the resulting `TimelineState`.

### Manual reducer path

```ts
import { OrderedRunEventQueue } from "@crewbeelab/waggle-sdk/events";
import { createTimelineState, reduceTimelineEvent } from "@crewbeelab/waggle-sdk/view";

const queue = new OrderedRunEventQueue({
  fromSequence: 0,
  onGap: ({ expected, received }) => {
    // Optional: call client.runs.events(runId, { fromSequence: expected - 1 })
    // to backfill missing events.
    console.warn("RunEvent gap", { expected, received });
  }
});

let timeline = createTimelineState(runId, sessionId);

for await (const event of client.runs.events(runId, { fromSequence: 0 })) {
  if ("raw" in event) continue;
  for (const ready of queue.push(event)) {
    timeline = reduceTimelineEvent(timeline, ready);
  }
  renderConversationTimeline(timeline.orderedSegmentIds.map((id) => timeline.segmentsById[id]));
}
```

### RunLoopStrip

Use `RunLoopStrip` for the header / compact status row. It is a state summary, not a stepper.

```ts
import { createRunLoopStripState, reduceRunLoopStripEvent } from "@crewbeelab/waggle-sdk/view";

let strip = createRunLoopStripState();

for await (const event of client.runs.events(runId)) {
  if ("raw" in event) continue;
  strip = reduceRunLoopStripEvent(strip, event);
  renderRunLoopStrip(strip.phase, strip.label, strip.stats);
}
```

Phases:

- `idle`
- `thinking`
- `using_tools`
- `waiting_for_approval`
- `applying_changes`
- `done`
- `failed`
- `cancelled`

### Tool segment rendering

```ts
import { buildToolSegmentView } from "@crewbeelab/waggle-sdk/view";

const view = buildToolSegmentView(segment.publicView, {
  productMode: !developerMode,
  developerMode
});
```

Product Mode should not show `toolName` or `developerRefs`. Direct Mode may show technical details when useful.

### SDK client route helpers

New or updated methods:

```ts
client.runs.events(runId, {
  fromSequence: 123,
  limit: 500,
  includeDeveloperEvents: developerMode,
  visibility: developerMode ? "developer" : undefined
});

client.runs.eventStreamPath(runId, {
  fromSequence: 123,
  eventName: "typed"
});

client.runs.toolCalls(runId);
client.runs.toolCall(runId, toolCallId);
client.runs.toolCallOutput(runId, toolCallId);
client.runs.rawToolOutput(runId, toolCallId); // Developer Mode only.
client.runs.diff(runId, diffId);
client.runs.diffFile(runId, diffId, path);
```

## Desktop timeline segments

Desktop should render `TimelineState.orderedSegmentIds` in order. Expected segment kinds:

- `assistant_text`
- `tool_call`
- `approval`
- `diff_summary`
- `artifact`
- `error`
- `system_note`

Rendering guidance:

- `assistant_text`: stream text with SDK buffering cadence; final text may be corrected by `message.part.completed`.
- `tool_call`: render `publicView.title`, `summary`, `target`, `inputPreview`, `outputPreview`, `durationMs`, and action refs.
- `approval`: render an inline approval card. If `diffRef` is present, require a Review Diff action before approve.
- `diff_summary`: render changed file count and changed file list; link to the diff inspector.
- `artifact`: link to artifact inspector.
- `error`: show terminal failure reason or tool failure summary.

Desktop should not show an unhelpful fallback such as only `Agent used a tool` when `publicView.title` / `summary` / `target` are available.

## Approval and diff behavior

For file modification approval:

1. `tool.call.*` creates or updates the tool segment.
2. `workspace.operation.recorded` records the workspace-side action.
3. `diff.created` creates a diff segment and carries `diffId` / `toolCallId` / `workspaceOperationId` correlation.
4. `confirmation.required` or `confirmation.requested` creates an approval segment.
5. Desktop should use `diffRef` / `diffId` to enable Review Diff.
6. If approve is attempted before the diff is ready, Control Plane returns `409 DIFF_NOT_READY`.

Desktop behavior:

- Disable or guard approve until the diff has been loaded.
- If `DIFF_NOT_READY` is returned, keep the approval pending and show “Review diff is still being prepared”.
- Do not treat a missing diff as approval success.

## Security boundaries Desktop must preserve

- Default conversation timeline uses public RunEvents only.
- Do not fetch `/trace` to build the ordinary conversation timeline.
- Do not read raw tool `input`, `args`, or `output` from trace payloads to build tool UI.
- Do not call `/dev/.../raw-output` outside Developer Mode.
- Product Mode hides `toolName`, ToolProvider details, `developerRefs`, raw payloads, RunProviderSurface internals, and RunPermissionBoundary internals.
- Direct Mode may display technical tool names when useful, but raw secrets still must not be displayed.
- Secret-like fields and secret file content must not appear in `ToolPreview`.
- Raw model keys remain outside Desktop renderer.

## Desktop iteration tasks

Recommended order:

1. Upgrade `@crewbeelab/waggle-sdk` to the published version that includes this handoff.
2. Replace raw trace-based default run UI with `createRunTimelineController()` or manual `OrderedRunEventQueue + reduceTimelineEvent`.
3. Add a `ConversationTimeline` component that renders timeline segments by `orderedSegmentIds`.
4. Add `RunLoopStrip` in the run header using `reduceRunLoopStripEvent()`.
5. Render `ToolCallSegment` from `ToolCallPublicView` and `buildToolSegmentView()`.
6. Add tool preview blocks for text/file/diff/terminal/json summary previews.
7. Add inline approval card support and require Review Diff for file modifications.
8. Add diff inspector using `client.runs.diff()` and `client.runs.diffFile()`.
9. Keep `Tool Calls`, `Trace`, `Audit`, and raw output views behind Inspector / Developer Mode.
10. Add reconnect behavior using last applied sequence.
11. Add tests for interleaved text-tool-text, tool failure, approval+diff, duplicate/gap events, and Product Mode toolName hiding.

## Desktop acceptance criteria

- Desktop can connect to Control Plane and verify SDK compatibility.
- A run renders assistant text, tool calls, approvals, diffs, artifacts, and errors inline by `RunEvent.sequence`.
- SSE reconnect resumes without duplicated timeline segments.
- Duplicate events do not create duplicate segments.
- Out-of-order events are ordered before reduction.
- Short CJK / Latin deltas render at readable cadence.
- Product Mode hides `toolName` and `developerRefs`.
- Tool segments show useful title/summary/target, not just “Agent used a tool”.
- Public tool output view shows previews only.
- Developer Mode can open trace/evidence/raw-output, but ordinary timeline does not depend on those routes.
- File modification approval requires diff review; `DIFF_NOT_READY` remains pending.

## Verified upstream checks

Upstream implementation was verified with:

- `waggle-sdk`: `npm run check`
- `waggle`: `npm run diagnostics`
- `waggle`: `npm test`
- `waggle`: `npm run typecheck`
- `waggle`: `npm run build`
