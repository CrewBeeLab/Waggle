export type TaskAttentionKind = "approval_required" | "completed" | "failed" | "cancelled" | "expired";

export type TaskAttentionStatus = "pending" | "resolved" | "succeeded" | "failed" | "cancelled" | "expired";

/**
 * A privacy-bounded discovery record. Detail remains authoritative on the
 * referenced Run and confirmation endpoints.
 */
export interface TaskAttentionItem {
  readonly id: string;
  readonly cursor: string;
  readonly projectId: string;
  readonly sessionId: string;
  readonly runId: string;
  readonly kind: TaskAttentionKind;
  readonly occurredAt: string;
  readonly requiresAction: boolean;
  readonly title: string;
  readonly status: TaskAttentionStatus;
}

export interface TaskAttentionFeedRetention {
  readonly mode: "source_event_history";
  readonly earliestCursor?: string;
  readonly latestCursor?: string;
}

export interface TaskAttentionFeedResponse {
  readonly items: readonly TaskAttentionItem[];
  /** Exclusive resume cursor. GET has no read/unread side effect. */
  readonly nextCursor?: string;
  readonly hasMore: boolean;
  readonly retention: TaskAttentionFeedRetention;
}
