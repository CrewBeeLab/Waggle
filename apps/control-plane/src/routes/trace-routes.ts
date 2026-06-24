import type { ControlPlaneRoute } from "./route-contract.js";

export const traceApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/runs/:runId/tool-calls", ownerModule: "trace", description: "Read tool call trace entries for a run", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/tool-calls/:toolCallId", ownerModule: "trace", description: "Read the public view for a tool call", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/runs/:runId/tool-calls/:toolCallId/output", ownerModule: "trace", description: "Read safe preview output for a tool call", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/dev/runs/:runId/tool-calls/:toolCallId/raw-output", ownerModule: "trace", description: "Read developer raw tool output for a tool call", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/diffs/:diffId", ownerModule: "trace", description: "Read a run diff summary", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/runs/:runId/diffs/:diffId/files/:path", ownerModule: "trace", description: "Read a file entry from a run diff", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/runs/:runId/permission-decisions", ownerModule: "trace", description: "Read Permission Guard decisions for a run", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/audit", ownerModule: "audit", description: "Read audit records for a run", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/memory-events", ownerModule: "trace", description: "Read memory recall and proposal trace entries for a run", audience: "developer_console" }
];
