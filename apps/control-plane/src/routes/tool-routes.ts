import type { ControlPlaneRoute } from "./route-contract.js";

export const toolApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/tools", ownerModule: "tools", description: "List governed tools", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/tools/:toolName", ownerModule: "tools", description: "Read tool definition", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/tools/validate", ownerModule: "tools", description: "Validate ToolDefinition contract and schema", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/tools/explain-permission", ownerModule: "permissions", description: "Explain Tool permission against a RunPermissionBoundary", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
