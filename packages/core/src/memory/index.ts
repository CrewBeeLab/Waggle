export const memoryLayers = [
  "run_scratch",
  "session_window",
  "working_summary",
  "long_term_user",
  "workspace_product_owned",
  "package_evolution"
] as const;

export const allowedMemoryTools = ["memory.recall", "memory.propose_write", "memory.propose_forget"] as const;

export const deniedMemoryTools = ["memory.raw_write", "memory.raw_delete", "memory.export_all", "memory.cross_workspace_read"] as const;

export const contextPriority = [
  "System Safety Policy",
  "Permission Policy",
  "Agent Package Prompt",
  "Current User Instruction",
  "Product Business Context",
  "Session Summary",
  "Relevant Long-term Memory",
  "Tool Results"
] as const;
