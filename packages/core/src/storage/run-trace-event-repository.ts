import type { RunTraceEvent } from "@crewbeelab/waggle-protocol";
import type { WaggleRepository } from "./repositories.js";

export type AppendRunTraceEventInput = Omit<RunTraceEvent, "id" | "sequence"> & { readonly id?: string };

export interface RunTraceEventQuery {
  readonly runIds?: readonly string[];
  readonly types?: readonly string[];
  readonly afterSequence?: number;
}

export interface RunTraceEventRepository extends WaggleRepository<RunTraceEvent> {
  append(input: AppendRunTraceEventInput): Promise<RunTraceEvent>;
  query(input: RunTraceEventQuery): Promise<readonly RunTraceEvent[]>;
}

export class SequentialRunTraceEventRepository implements RunTraceEventRepository {
  readonly id: string;
  readonly #tails = new Map<string, Promise<void>>();
  readonly #lastSequenceByRun = new Map<string, number>();

  constructor(private readonly repository: WaggleRepository<RunTraceEvent>) {
    this.id = repository.id;
  }

  async create(input: RunTraceEvent) {
    const result = await this.repository.create(input);
    this.observe(input);
    return result;
  }

  async upsert(input: RunTraceEvent) {
    const result = await this.repository.upsert(input);
    this.observe(input);
    return result;
  }

  get(id: string) {
    return this.repository.get(id);
  }

  list() {
    return this.repository.list();
  }

  async query(input: RunTraceEventQuery): Promise<readonly RunTraceEvent[]> {
    if (input.runIds?.length === 0 || input.types?.length === 0) return [];
    const runIds = input.runIds === undefined ? undefined : new Set(input.runIds);
    const types = input.types === undefined ? undefined : new Set(input.types);
    return (await this.repository.list())
      .filter((event) => runIds === undefined || runIds.has(event.runId))
      .filter((event) => types === undefined || types.has(event.type))
      .filter((event) => input.afterSequence === undefined || event.sequence > input.afterSequence)
      .sort(compareTraceEvents);
  }

  async append(input: AppendRunTraceEventInput): Promise<RunTraceEvent> {
    const previous = this.#tails.get(input.runId) ?? Promise.resolve();
    const operation = previous.then(async () => {
      if (input.id !== undefined) {
        const existing = await this.repository.get(input.id);
        if (existing !== undefined) return existing;
      }
      let previousSequence = this.#lastSequenceByRun.get(input.runId);
      if (previousSequence === undefined) {
        const events = await this.repository.list();
        previousSequence = events.filter((event) => event.runId === input.runId).reduce((maximum, event) => Math.max(maximum, event.sequence), 0);
        this.#lastSequenceByRun.set(input.runId, previousSequence);
      }
      const sequence = previousSequence + 1;
      const event: RunTraceEvent = {
        ...input,
        id: input.id ?? traceEventId(input.runId, sequence),
        sequence
      };
      await this.repository.create(event);
      this.observe(event);
      return event;
    });
    const tail = operation.then(() => undefined, () => undefined);
    this.#tails.set(input.runId, tail);
    try {
      return await operation;
    } finally {
      if (this.#tails.get(input.runId) === tail) this.#tails.delete(input.runId);
    }
  }

  private observe(event: RunTraceEvent): void {
    this.#lastSequenceByRun.set(event.runId, Math.max(this.#lastSequenceByRun.get(event.runId) ?? 0, event.sequence));
  }
}

function compareTraceEvents(left: RunTraceEvent, right: RunTraceEvent): number {
  return left.runId.localeCompare(right.runId) || left.sequence - right.sequence || left.id.localeCompare(right.id);
}

function traceEventId(runId: string, sequence: number): string {
  return `trace_${runId}_${sequence.toString().padStart(4, "0")}`;
}
