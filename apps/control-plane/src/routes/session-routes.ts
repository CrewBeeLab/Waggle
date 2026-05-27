import type { ControlPlaneRoute } from "./route-contract.js";

export const sessionApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "POST", path: "/waggle/v1/sessions", ownerModule: "sessions", description: "Create or bind an AgentSession", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId", ownerModule: "sessions", description: "Read AgentSession metadata", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "PATCH", path: "/waggle/v1/sessions/:sessionId", ownerModule: "sessions", description: "Patch AgentSession metadata", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/messages", ownerModule: "sessions", description: "Read session messages", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/summary", ownerModule: "context", description: "Read session summary", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/environment", ownerModule: "environments", description: "Read session ExecutionEnvironment", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/runs", ownerModule: "runtime", description: "List AgentRuns for a session", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/session-world", ownerModule: "sessions", description: "Resolve AgentSessionWorld for debugging and scheduling", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/sessions/:sessionId/runs", ownerModule: "runtime", description: "Create an AgentRun inside a session", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/sessions/:sessionId/compact", ownerModule: "context", description: "Compact session context", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/sessions/:sessionId/close", ownerModule: "sessions", description: "Close an AgentSession", audience: "product_backend", implementationStatus: "contract_skeleton" }
];
