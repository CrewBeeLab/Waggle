import type { AgentRunRecord, RunStatus } from "@crewbeelab/waggle-protocol";
import type { WaggleRepository } from "./repositories.js";

const terminalStatuses = new Set<RunStatus>(["succeeded", "failed", "cancelled", "expired"]);

export interface AgentRunTerminalTransitionResult {
  readonly record: AgentRunRecord | undefined;
  readonly transitioned: boolean;
}

export interface AgentRunStateRepository extends WaggleRepository<AgentRunRecord> {
  transitionToTerminal(input: AgentRunRecord): Promise<AgentRunTerminalTransitionResult>;
}

export class SequentialAgentRunStateRepository implements AgentRunStateRepository {
  readonly id: string;
  readonly #tails = new Map<string, Promise<void>>();

  constructor(private readonly repository: WaggleRepository<AgentRunRecord>) {
    this.id = repository.id;
  }

  create(input: AgentRunRecord) {
    return this.repository.create(input);
  }

  upsert(input: AgentRunRecord) {
    return this.repository.upsert(input);
  }

  get(id: string) {
    return this.repository.get(id);
  }

  list() {
    return this.repository.list();
  }

  async transitionToTerminal(input: AgentRunRecord): Promise<AgentRunTerminalTransitionResult> {
    if (!terminalStatuses.has(input.status)) throw new Error(`AgentRun terminal transition requires a terminal status: ${input.status}`);
    const previous = this.#tails.get(input.id) ?? Promise.resolve();
    const operation = previous.then(async () => {
      const current = await this.repository.get(input.id);
      if (current === undefined || terminalStatuses.has(current.status)) return { record: current, transitioned: false };
      await this.repository.upsert(input);
      return { record: input, transitioned: true };
    });
    const tail = operation.then(() => undefined, () => undefined);
    this.#tails.set(input.id, tail);
    try {
      return await operation;
    } finally {
      if (this.#tails.get(input.id) === tail) this.#tails.delete(input.id);
    }
  }
}
