import type { ControlPlaneRoute } from "./route-contract.js";

export const projectApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "POST", path: "/waggle/v1/projects", ownerModule: "projects", description: "Create a Project and its default internal Workspace", audience: "product_backend", implementationStatus: "implemented" },
  { method: "POST", path: "/waggle/v1/projects:upsert", ownerModule: "projects", description: "Idempotently create or find a Project by externalRef", audience: "product_backend", implementationStatus: "implemented" },
  { method: "GET", path: "/waggle/v1/projects/:projectId", ownerModule: "projects", description: "Read Project metadata without requiring external workspaceId knowledge", audience: "product_backend", implementationStatus: "implemented" },
  { method: "POST", path: "/waggle/v1/projects/:projectId/runs", ownerModule: "projects", description: "Create an AgentRun on a Project through internal Workspace resolution", audience: "product_backend", implementationStatus: "implemented" },
  { method: "POST", path: "/waggle/v1/runs", ownerModule: "projects", description: "Create an AgentRun by Project externalRef or inline Project reference", audience: "product_backend", implementationStatus: "implemented" },
  { method: "GET", path: "/waggle/internal/v1/projects/:projectId/workspaces", ownerModule: "workspaces", description: "Debug Project to Workspace mapping", audience: "developer_console", implementationStatus: "implemented" },
  { method: "GET", path: "/waggle/internal/v1/workspaces/:workspaceId", ownerModule: "workspaces", description: "Debug internal WorkspaceRecord", audience: "developer_console", implementationStatus: "implemented" },
  { method: "GET", path: "/waggle/internal/v1/runs/:runId/workspace-view", ownerModule: "workspaces", description: "Debug run-scoped RunWorkspaceView", audience: "developer_console", implementationStatus: "implemented" }
];
