export interface LocalWriteQueueEntry {
  readonly name: string;
  readonly enqueuedAt: string;
}

export class LocalWriteQueue {
  #tail: Promise<void> = Promise.resolve();
  #pending = 0;

  get pending(): number {
    return this.#pending;
  }

  enqueue<T>(name: string, fn: () => Promise<T>): Promise<T> {
    this.#pending += 1;
    const run = this.#tail.then(fn, fn);
    this.#tail = run.then(
      () => {
        this.#pending -= 1;
      },
      () => {
        this.#pending -= 1;
      }
    );
    return run;
  }
}

export const localWriteQueuePlan = {
  owner: "LocalStorageService",
  concurrency: 1,
  requiredForDriver: "sqlite",
  rendererDirectWritesAllowed: false,
  workerDirectWritesAllowed: false,
  implementationStatus: "driver_scaffold"
} as const;
