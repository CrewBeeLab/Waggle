export type ActiveTaskStatus = "queued" | "starting" | "running" | "waiting_confirmation";

export interface ActiveTaskItem {
  readonly projectId: string;
  readonly sessionId: string;
  readonly runId: string;
  readonly status: ActiveTaskStatus;
  readonly updatedAt: string;
  readonly requiresAction: boolean;
  /** Highest persisted RunEvent sequence at snapshot read time. */
  readonly eventSequence: number;
}

export interface ActiveTaskSnapshotResponse {
  readonly items: readonly ActiveTaskItem[];
  readonly snapshotAt: string;
  readonly nextCursor?: string;
  readonly hasMore: boolean;
}
