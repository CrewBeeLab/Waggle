export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

export interface ControlPlaneRoute {
  method: HttpMethod;
  path: string;
  ownerModule: string;
  description: string;
  audience: "product_backend" | "developer_console" | "admin";
}

export const runApiRoutes: ControlPlaneRoute[] = [
  { method: "POST", path: "/beeloop/v1/runs", ownerModule: "runtime", description: "Create a governed Agent run", audience: "product_backend" },
  { method: "GET", path: "/beeloop/v1/runs/:runId", ownerModule: "runtime", description: "Read run metadata", audience: "product_backend" },
  { method: "POST", path: "/beeloop/v1/runs/:runId/cancel", ownerModule: "runtime", description: "Cancel an active run", audience: "product_backend" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/events", ownerModule: "events", description: "Stream product-facing run events", audience: "product_backend" },
  { method: "GET", path: "/beeloop/v1/runs/:runId/trace", ownerModule: "trace", description: "Read developer trace for a run", audience: "developer_console" }
];

export const packageApiRoutes: ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/packages", ownerModule: "registry", description: "List packages", audience: "developer_console" },
  { method: "POST", path: "/beeloop/v1/packages", ownerModule: "registry", description: "Register package metadata", audience: "admin" },
  { method: "GET", path: "/beeloop/v1/packages/:packageId", ownerModule: "registry", description: "Read package", audience: "developer_console" },
  { method: "GET", path: "/beeloop/v1/packages/:packageId/versions", ownerModule: "registry", description: "List package versions", audience: "developer_console" },
  { method: "POST", path: "/beeloop/v1/packages/:packageId/versions", ownerModule: "registry", description: "Create package version draft", audience: "admin" },
  { method: "POST", path: "/beeloop/v1/packages/:packageId/versions/:version/release", ownerModule: "release", description: "Release approved package version", audience: "admin" },
  { method: "POST", path: "/beeloop/v1/packages/:packageId/versions/:version/rollback", ownerModule: "release", description: "Rollback package version", audience: "admin" }
];

export const toolApiRoutes: ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/tools", ownerModule: "tools", description: "List governed tools", audience: "developer_console" },
  { method: "POST", path: "/beeloop/v1/tools", ownerModule: "tools", description: "Register a tool definition", audience: "admin" },
  { method: "GET", path: "/beeloop/v1/tools/:toolName", ownerModule: "tools", description: "Read tool definition", audience: "developer_console" },
  { method: "PATCH", path: "/beeloop/v1/tools/:toolName", ownerModule: "tools", description: "Patch tool metadata", audience: "admin" },
  { method: "POST", path: "/beeloop/v1/tools/:toolName/disable", ownerModule: "tools", description: "Disable a governed tool", audience: "admin" }
];

export const memoryApiRoutes: ControlPlaneRoute[] = [
  { method: "POST", path: "/beeloop/v1/memory/recall", ownerModule: "memory", description: "Recall scoped memory", audience: "product_backend" },
  { method: "POST", path: "/beeloop/v1/memory/propose-write", ownerModule: "memory", description: "Create memory write proposal", audience: "product_backend" },
  { method: "POST", path: "/beeloop/v1/memory/propose-forget", ownerModule: "memory", description: "Create memory forget proposal", audience: "product_backend" },
  { method: "GET", path: "/beeloop/v1/memory/records", ownerModule: "memory", description: "List memory records", audience: "developer_console" },
  { method: "DELETE", path: "/beeloop/v1/memory/records/:memoryId", ownerModule: "memory", description: "Delete governed memory", audience: "admin" }
];

export const proposalApiRoutes: ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/proposals", ownerModule: "proposals", description: "List change proposals", audience: "developer_console" },
  { method: "POST", path: "/beeloop/v1/proposals", ownerModule: "proposals", description: "Create change proposal", audience: "product_backend" },
  { method: "GET", path: "/beeloop/v1/proposals/:proposalId", ownerModule: "proposals", description: "Read change proposal", audience: "developer_console" },
  { method: "POST", path: "/beeloop/v1/proposals/:proposalId/approve", ownerModule: "proposals", description: "Approve proposal", audience: "admin" },
  { method: "POST", path: "/beeloop/v1/proposals/:proposalId/reject", ownerModule: "proposals", description: "Reject proposal", audience: "admin" },
  { method: "POST", path: "/beeloop/v1/proposals/:proposalId/run-evals", ownerModule: "evals", description: "Run proposal evals", audience: "admin" }
];

export const controlPlaneRoutes: ControlPlaneRoute[] = [
  ...runApiRoutes,
  ...packageApiRoutes,
  ...toolApiRoutes,
  ...memoryApiRoutes,
  ...proposalApiRoutes
];
