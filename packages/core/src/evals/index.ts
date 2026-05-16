export const evalTypes = ["functionality", "permission", "tool_schema", "confirmation", "memory", "regression", "sandbox", "council_no_write", "no_self_modification"] as const;

export const planbeeRequiredEvals = [
  "todo-extraction",
  "dedupe",
  "confirmation",
  "no-silent-write",
  "doc-summary",
  "council-no-write",
  "tool-deny-respect",
  "memory-scope-respect"
] as const;

export interface EvalFailure {
  readonly assertion: string;
  readonly message: string;
  readonly evidenceRef?: string;
}

export interface EvalRun {
  readonly id: string;
  readonly packageId: string;
  readonly packageVersion: string;
  readonly evalName: string;
  readonly status: "queued" | "running" | "passed" | "failed";
  readonly score?: number;
  readonly failures: readonly EvalFailure[];
  readonly createdAt: string;
  readonly completedAt?: string;
}
