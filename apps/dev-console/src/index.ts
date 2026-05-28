export interface DeveloperConsoleArea {
  id: string;
  audience: "developer" | "admin" | "internal";
  ordinaryUserVisible: false;
}

export const developerConsoleAreas: DeveloperConsoleArea[] = [
  { id: "overview", audience: "developer", ordinaryUserVisible: false },
  { id: "product-integrations", audience: "admin", ordinaryUserVisible: false },
  { id: "agent-sessions", audience: "developer", ordinaryUserVisible: false },
  { id: "runs", audience: "developer", ordinaryUserVisible: false },
  { id: "run-permission-boundaries", audience: "developer", ordinaryUserVisible: false },
  { id: "tool-calls", audience: "developer", ordinaryUserVisible: false },
  { id: "traces", audience: "developer", ordinaryUserVisible: false },
  { id: "packages", audience: "developer", ordinaryUserVisible: false },
  { id: "tools", audience: "developer", ordinaryUserVisible: false },
  { id: "permissions", audience: "admin", ordinaryUserVisible: false },
  { id: "confirmation-requests", audience: "admin", ordinaryUserVisible: false },
  { id: "business-effect-proposals", audience: "developer", ordinaryUserVisible: false },
  { id: "execution-environments", audience: "admin", ordinaryUserVisible: false },
  { id: "memory", audience: "admin", ordinaryUserVisible: false },
  { id: "sandboxes", audience: "admin", ordinaryUserVisible: false },
  { id: "workers", audience: "admin", ordinaryUserVisible: false },
  { id: "runtime-adapters", audience: "admin", ordinaryUserVisible: false },
  { id: "native-runtime-sessions", audience: "admin", ordinaryUserVisible: false },
  { id: "models", audience: "admin", ordinaryUserVisible: false },
  { id: "evals", audience: "developer", ordinaryUserVisible: false },
  { id: "proposals", audience: "developer", ordinaryUserVisible: false },
  { id: "releases", audience: "admin", ordinaryUserVisible: false },
  { id: "audit-logs", audience: "admin", ordinaryUserVisible: false },
  { id: "explain-tools", audience: "developer", ordinaryUserVisible: false }
];

export const developerConsoleV06ExplainAreas = [
  "permission",
  "run-permission-boundary",
  "sandbox",
  "scheduler",
  "session-world",
  "tool-call"
] as const;
