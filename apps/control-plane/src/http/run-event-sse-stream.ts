import { once } from "node:events";
import type { RunTraceEvent } from "@crewbeelab/waggle-protocol";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ControlPlaneServices } from "../services.js";

export interface RunEventsQuery {
  readonly after?: string;
}

export type RunEventStreamRequest = FastifyRequest<{ Querystring: RunEventsQuery; Params: { readonly runId: string } }>;

const ssePollIntervalMs = 250;
const sseHeartbeatIntervalMs = 15_000;

export async function streamRunEventsAsSse(input: { readonly services: ControlPlaneServices; readonly request: RunEventStreamRequest; readonly reply: FastifyReply; readonly runId: string }): Promise<FastifyReply> {
  let after = Math.max(readAfterSequence(input.request.query.after), readAfterSequence(readLastEventId(input.request.headers["last-event-id"])));
  let closed = false;
  input.request.raw.on("close", () => {
    closed = true;
  });
  input.reply.raw.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache",
    "connection": "keep-alive",
    "x-accel-buffering": "no"
  });
  await writeSseRaw(input.reply, "retry: 1000\n\n");
  let nextHeartbeatAt = Date.now();
  while (!closed && !input.reply.raw.writableEnded) {
    const events = (await input.services.runEvidence.listProductRunEvents(input.runId)).filter((event) => event.sequence > after);
    const terminal = await writeRunEvents(input.reply, events);
    const lastEvent = events.at(-1);
    if (lastEvent !== undefined) {
      after = Math.max(after, lastEvent.sequence);
    }
    if (terminal) break;
    const run = await input.services.runs.get(input.runId);
    if (run === undefined || isTerminalRunStatus(readStringField(run, "status"))) {
      await writeHeartbeat(input.reply, input.runId, after);
      break;
    }
    if (Date.now() >= nextHeartbeatAt) {
      await writeHeartbeat(input.reply, input.runId, after);
      nextHeartbeatAt = Date.now() + sseHeartbeatIntervalMs;
    }
    await delay(ssePollIntervalMs);
  }
  if (!input.reply.raw.writableEnded) input.reply.raw.end();
  return input.reply;
}

function readAfterSequence(value: string | undefined): number {
  if (value === undefined) return 0;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function readLastEventId(value: string | readonly string[] | undefined): string | undefined {
  if (typeof value === "string") return value;
  if (value === undefined) return undefined;
  return typeof value[0] === "string" ? value[0] : undefined;
}

async function writeRunEvents(reply: FastifyReply, events: readonly RunTraceEvent[]): Promise<boolean> {
  let terminal = false;
  for (const event of events) {
    await writeSseRaw(reply, `id: ${event.sequence}\n`);
    await writeSseRaw(reply, "event: run.event\n");
    await writeSseRaw(reply, `data: ${JSON.stringify(event)}\n\n`);
    terminal = terminal || isTerminalRunEvent(event.type);
  }
  return terminal;
}

async function writeHeartbeat(reply: FastifyReply, runId: string, after: number): Promise<void> {
  await writeSseRaw(reply, "event: run.heartbeat\n");
  await writeSseRaw(reply, `data: ${JSON.stringify({ runId, after })}\n\n`);
}

async function writeSseRaw(reply: FastifyReply, chunk: string): Promise<void> {
  if (reply.raw.writableEnded) return;
  if (!reply.raw.write(chunk)) {
    await once(reply.raw, "drain");
  }
}

async function delay(milliseconds: number): Promise<void> {
  await new Promise<void>((resolvePromise) => globalThis.setTimeout(resolvePromise, milliseconds));
}

function isTerminalRunEvent(type: string): boolean {
  return type === "run.succeeded" || type === "run.failed" || type === "run.cancelled" || type === "run.expired";
}

function isTerminalRunStatus(status: string | undefined): boolean {
  return status === "succeeded" || status === "failed" || status === "cancelled" || status === "expired";
}

function readStringField(value: unknown, key: string): string | undefined {
  if (!isJsonObject(value)) return undefined;
  const found = value[key];
  return typeof found === "string" && found.length > 0 ? found : undefined;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
