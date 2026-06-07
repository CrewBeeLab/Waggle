import type { ControlPlaneRoute } from "./route-contract.js";

export const devApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/console", ownerModule: "dev-console", description: "Serve the real HTTP-first Waggle developer console web client", audience: "developer_console" },
  { method: "GET", path: "/waggle/console/app.js", ownerModule: "dev-console", description: "Serve the Waggle developer console browser client script", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/dev-console/capabilities", ownerModule: "dev-console", description: "Read developer console runtime capabilities", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/dev/runtime-adapters", ownerModule: "runtime", description: "Read runtime adapter contract metadata", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/dev/schema-contracts", ownerModule: "schemas", description: "Read SDK schema contract metadata", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/dev/projects/:projectId/workspace", ownerModule: "workspaces", description: "Read Project internal Workspace debug records", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/dev/runs/:runId/workspace-view", ownerModule: "workspaces", description: "Read run-scoped RunWorkspaceView debug record", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/dev/runs/:runId/workspace-operations", ownerModule: "workspaces", description: "Read workspace operation evidence and diff summary for a run", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/explain/permission", ownerModule: "permissions", description: "Explain a RunPermissionBoundary or Tool Permission decision", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/explain/sandbox", ownerModule: "sandbox", description: "Explain SandboxProfile selection and denial reasons", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/explain/scheduler", ownerModule: "workers", description: "Explain RunnerWorker scheduling", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/explain/session-world", ownerModule: "sessions", description: "Explain AgentSessionWorld resolution", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/explain/run-permission-boundary", ownerModule: "permissions", description: "Explain compiled RunPermissionBoundary decision matrix", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/explain/tool-call", ownerModule: "tools", description: "Explain Tool Proxy validation, idempotency, confirmation, redaction, and trace/audit for a tool call", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/dev/explain/permission", ownerModule: "permissions", description: "Explain a RunPermissionBoundary or Tool Permission decision", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/dev/explain/sandbox", ownerModule: "sandbox", description: "Explain SandboxProfile selection and denial reasons", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/dev/explain/scheduler", ownerModule: "workers", description: "Explain RunnerWorker scheduling", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/dev/explain/session-world", ownerModule: "sessions", description: "Explain AgentSessionWorld resolution", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/dev/explain/run-permission-boundary", ownerModule: "permissions", description: "Explain compiled RunPermissionBoundary decision matrix", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/dev/explain/tool-call", ownerModule: "tools", description: "Explain Tool Proxy validation, idempotency, confirmation, redaction, and trace/audit for a tool call", audience: "developer_console" }
];
