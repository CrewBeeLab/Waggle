import type { ControlPlaneRoute } from "./route-contract.js";

export const sessionApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "POST", path: "/waggle/v1/sessions", ownerModule: "sessions", description: "Create or bind an AgentSession", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId", ownerModule: "sessions", description: "Read AgentSession metadata", audience: "product_backend" },
  { method: "PATCH", path: "/waggle/v1/sessions/:sessionId", ownerModule: "sessions", description: "Patch AgentSession metadata", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/messages", ownerModule: "sessions", description: "Read session messages", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/summary", ownerModule: "context", description: "Read session summary", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/environment", ownerModule: "environments", description: "Read session ExecutionEnvironment", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/runs", ownerModule: "runtime", description: "List AgentRuns for a session", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/session-world", ownerModule: "sessions", description: "Resolve AgentSessionWorld for debugging and scheduling", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/sessions/:sessionId/provider-profile", ownerModule: "providers", description: "Create or replace a SessionProviderProfile for optional Provider capability selection", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/sessions/:sessionId/provider-profile", ownerModule: "providers", description: "Read the SessionProviderProfile for a session", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/sessions/:sessionId/runs", ownerModule: "runtime", description: "Create an AgentRun inside a session", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/sessions/:sessionId/compact", ownerModule: "context", description: "Compact session context", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/sessions/:sessionId/archive", ownerModule: "sessions", description: "Archive an AgentSession", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/sessions/:sessionId/close", ownerModule: "sessions", description: "Deprecated compatibility wrapper for archive AgentSession", audience: "product_backend", deprecated: true }
];
