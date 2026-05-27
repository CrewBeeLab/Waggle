import type { ControlPlaneRoute } from "./route-contract.js";

export const toolApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/tools", ownerModule: "tools", description: "List governed tools", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/tools", ownerModule: "tools", description: "Register a tool definition", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/tools/:toolName", ownerModule: "tools", description: "Read tool definition", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "PATCH", path: "/waggle/v1/tools/:toolName", ownerModule: "tools", description: "Patch tool metadata", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/tools/:toolName/disable", ownerModule: "tools", description: "Disable a governed tool", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/tools/:toolName/calls", ownerModule: "trace", description: "Read governed tool call history", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
