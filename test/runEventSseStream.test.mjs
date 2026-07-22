import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { streamRunEventsAsSse } from "../apps/control-plane/dist/http/run-event-sse-stream.js";

test("SSE waits for the durable terminal event after Run status becomes terminal", async () => {
  const started = traceEvent("trace_started", "run.started", 1);
  const succeeded = traceEvent("trace_succeeded", "run.succeeded", 2);
  let reads = 0;
  const cursors = [];
  const services = {
    runEvidence: {
      async listProductRunEvents(_runId, afterSequence) {
        reads += 1;
        cursors.push(afterSequence);
        return reads === 1 ? [started] : [succeeded];
      }
    },
    runs: { async get() { return { status: "succeeded" }; } }
  };
  const requestRaw = new EventEmitter();
  const responseRaw = new PassThrough();
  let body = "";
  responseRaw.setEncoding("utf8");
  responseRaw.on("data", (chunk) => { body += chunk; });
  responseRaw.writeHead = () => responseRaw;

  await streamRunEventsAsSse({
    services,
    request: { query: {}, headers: {}, raw: requestRaw },
    reply: { raw: responseRaw },
    runId: "run_sse_terminal_race"
  });

  assert.ok(reads >= 2);
  assert.deepEqual(cursors.slice(0, 2), [0, 1]);
  assert.match(body, /event: run\.started/u);
  assert.match(body, /event: run\.succeeded/u);
  assert.match(body, /"sequence":2/u);
});

function traceEvent(id, type, sequence) {
  return {
    id,
    runId: "run_sse_terminal_race",
    type,
    sequence,
    timestamp: new Date(Date.UTC(2026, 6, 22, 0, 0, sequence)).toISOString(),
    visibility: "product",
    payload: {}
  };
}
