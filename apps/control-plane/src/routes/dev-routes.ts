import type { ControlPlaneRoute } from "./route-contract.js";

export const devApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/dev/runtime-adapters", ownerModule: "runtime", description: "Read runtime adapter contract metadata", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/waggle/v1/dev/schema-contracts", ownerModule: "schemas", description: "Read SDK schema contract metadata", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/explain/permission", ownerModule: "permissions", description: "Explain a RunPermissionBoundary or Tool Permission decision", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/explain/sandbox", ownerModule: "sandbox", description: "Explain SandboxProfile selection and denial reasons", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/explain/scheduler", ownerModule: "workers", description: "Explain RunnerWorker scheduling", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/explain/session-world", ownerModule: "sessions", description: "Explain AgentSessionWorld resolution", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/explain/run-permission-boundary", ownerModule: "permissions", description: "Explain compiled RunPermissionBoundary decision matrix", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/explain/tool-call", ownerModule: "tools", description: "Explain Tool Proxy validation, idempotency, confirmation, redaction, trace, and audit for a tool call", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/dev/explain/permission", ownerModule: "permissions", description: "Explain a RunPermissionBoundary or Tool Permission decision", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/dev/explain/sandbox", ownerModule: "sandbox", description: "Explain SandboxProfile selection and denial reasons", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/dev/explain/scheduler", ownerModule: "workers", description: "Explain RunnerWorker scheduling", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/dev/explain/session-world", ownerModule: "sessions", description: "Explain AgentSessionWorld resolution", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/dev/explain/run-permission-boundary", ownerModule: "permissions", description: "Explain compiled RunPermissionBoundary decision matrix", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/waggle/v1/dev/explain/tool-call", ownerModule: "tools", description: "Explain Tool Proxy validation, idempotency, confirmation, redaction, trace, and audit for a tool call", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
