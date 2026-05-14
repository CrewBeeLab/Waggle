export interface DeveloperConsoleArea {
  id: string;
  audience: "developer" | "admin" | "internal";
  ordinaryUserVisible: false;
}

export const developerConsoleAreas: DeveloperConsoleArea[] = [
  { id: "runs", audience: "developer", ordinaryUserVisible: false },
  { id: "traces", audience: "developer", ordinaryUserVisible: false },
  { id: "packages", audience: "developer", ordinaryUserVisible: false },
  { id: "tools", audience: "developer", ordinaryUserVisible: false },
  { id: "permissions", audience: "admin", ordinaryUserVisible: false },
  { id: "memory", audience: "admin", ordinaryUserVisible: false },
  { id: "sandboxes", audience: "admin", ordinaryUserVisible: false },
  { id: "models", audience: "admin", ordinaryUserVisible: false },
  { id: "evals", audience: "developer", ordinaryUserVisible: false },
  { id: "proposals", audience: "developer", ordinaryUserVisible: false },
  { id: "releases", audience: "admin", ordinaryUserVisible: false },
  { id: "audit-logs", audience: "admin", ordinaryUserVisible: false }
];
