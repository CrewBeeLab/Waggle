export const releaseFlow = ["draft", "reviewing", "eval_running", "approved", "released", "deprecated", "rolled_back"] as const;

export const releaseRequiredEvidence = [
  "manifest hash",
  "prompt hash",
  "tool schema hash",
  "permission policy hash",
  "memory scope hash",
  "card schema hash",
  "eval result",
  "approval record",
  "rollback target"
] as const;
