import type { ControlPlaneRoute } from "./route-contract.js";

export const projectApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/projects", ownerModule: "projects", description: "List Projects visible to a Client Surface", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects", ownerModule: "projects", description: "Create a Project and its default internal Workspace", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects:upsert", ownerModule: "projects", description: "Idempotently create or update a Project by externalRef", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/projects/:projectId", ownerModule: "projects", description: "Read Project metadata without requiring external workspaceId knowledge", audience: "product_backend" },
  { method: "PATCH", path: "/waggle/v1/projects/:projectId", ownerModule: "projects", description: "Patch Project metadata and ProjectPolicy", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects/:projectId/archive", ownerModule: "projects", description: "Archive a Project without exposing internal Workspace operations", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/projects/:projectId/doctor", ownerModule: "projects", description: "Read Project-first workspace, package, and run readiness diagnostics", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/projects/:projectId/agent-packages", ownerModule: "projects", description: "List AgentPackages available for a Project", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects/:projectId/agent-packages", ownerModule: "projects", description: "Bind an AgentPackage to a Project without exposing Workspace internals", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/projects/:projectId/providers", ownerModule: "providers", description: "List ProviderBindings active or disabled for a Project", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects/:projectId/providers", ownerModule: "providers", description: "Bind a ProviderInstallation to a Project", audience: "product_backend" },
  { method: "PATCH", path: "/waggle/v1/projects/:projectId/providers/:bindingId", ownerModule: "providers", description: "Patch a Project ProviderBinding", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects/:projectId/providers/:bindingId/disable", ownerModule: "providers", description: "Disable a Project ProviderBinding", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/projects/:projectId/artifacts", ownerModule: "workspaces", description: "List Project-scoped artifact evidence without exposing internal Workspace identifiers", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects/:projectId/sessions", ownerModule: "sessions", description: "Create an AgentSession scoped to a Project and AgentPackage", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/projects/:projectId/sessions", ownerModule: "sessions", description: "List AgentSessions scoped to a Project without exposing Workspace internals", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/projects/:projectId/sessions/:sessionId", ownerModule: "sessions", description: "Read a Project-scoped AgentSession", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects/:projectId/sessions/:sessionId/close", ownerModule: "sessions", description: "Close a Project-scoped AgentSession", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/projects/:projectId/runs", ownerModule: "projects", description: "Create an AgentRun on a Project through internal Workspace resolution", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/runs", ownerModule: "projects", description: "Create an AgentRun by Waggle projectId", audience: "product_backend" },
  { method: "GET", path: "/waggle/internal/v1/projects/:projectId/workspaces", ownerModule: "workspaces", description: "Debug Project to Workspace mapping", audience: "developer_console" },
  { method: "GET", path: "/waggle/internal/v1/workspaces/:workspaceId", ownerModule: "workspaces", description: "Debug internal WorkspaceRecord", audience: "developer_console" },
  { method: "GET", path: "/waggle/internal/v1/runs/:runId/workspace-view", ownerModule: "workspaces", description: "Debug run-scoped RunWorkspaceView", audience: "developer_console" }
];
