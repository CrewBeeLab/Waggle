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
