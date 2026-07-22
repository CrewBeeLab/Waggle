import type { ControlPlaneRoute } from "./route-contract.js";

export const runApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/waggle/v1/runs/:runId", ownerModule: "runtime", description: "Read run metadata", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/runs/:runId/cancel", ownerModule: "runtime", description: "Cancel an active run", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/runs/:runId/execute", ownerModule: "runtime", description: "Execute a queued run by driving the PI/OpenCode-style agent loop to terminal through Waggle Tool Proxy and permission boundaries", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/runs/:runId/confirm", ownerModule: "permissions", description: "Record product-owned confirmation result for a run", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/runs/:runId/confirmations", ownerModule: "permissions", description: "Record product-owned confirmation result for a run", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/runs/:runId/confirmations", ownerModule: "permissions", description: "List pending and recorded confirmation requests for a run", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/runs/:runId/confirmations/:confirmationId/decide", ownerModule: "permissions", description: "Decide a run confirmation request using product-owned confirmation semantics", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/events", ownerModule: "events", description: "Stream product-facing run events", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/runs/:runId/events:stream", ownerModule: "events", description: "Read run events as an HTTP SSE stream with sequence resume", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/runs/:runId/events/stream", ownerModule: "events", description: "Read run events as an HTTP SSE stream with sequence resume", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/trace", ownerModule: "trace", description: "Read developer trace for a run", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/evidence", ownerModule: "trace", description: "Export a redacted run evidence bundle", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/governed-evidence", ownerModule: "trace", description: "Read product-safe governed Run Evidence summary and bounded details", audience: "product_backend" },
  { method: "GET", path: "/waggle/v1/runs/:runId/permissions", ownerModule: "permissions", description: "Read aggregate permission view for a run", audience: "developer_console" },
  { method: "POST", path: "/waggle/v1/runs/:runId/permissions/explain", ownerModule: "permissions", description: "Explain a permission decision in the context of one run", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/run-permission-boundary", ownerModule: "permissions", description: "Read RunPermissionBoundary for a run", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/provider-surface", ownerModule: "providers", description: "Read the run-scoped RunProviderSurface", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/provider-surface/explain", ownerModule: "providers", description: "Explain provider capability resolution for a run", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/run-model-surface", ownerModule: "runtime", description: "Read the run-scoped RunModelSurface", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/runs/:runId/run-model-surface/explain", ownerModule: "runtime", description: "Explain model resolution for a run", audience: "developer_console" },
  { method: "GET", path: "/waggle/v1/confirmations/:confirmationId", ownerModule: "permissions", description: "Read a confirmation by id", audience: "product_backend" },
  { method: "POST", path: "/waggle/v1/confirmations/:confirmationId/decide", ownerModule: "permissions", description: "Decide a confirmation by id", audience: "product_backend" }
];
