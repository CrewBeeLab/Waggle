import type { ControlPlaneRoute } from "./route-contract.js";

export const memoryApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "POST", path: "/beeloop/v1/memory/recall", ownerModule: "memory", description: "Recall scoped memory", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/memory/propose-write", ownerModule: "memory", description: "Create memory write proposal", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/memory/propose-forget", ownerModule: "memory", description: "Create memory forget proposal", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/memory/records", ownerModule: "memory", description: "List memory records", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "DELETE", path: "/beeloop/v1/memory/records/:memoryId", ownerModule: "memory", description: "Delete governed memory", audience: "admin", implementationStatus: "contract_skeleton" }
];
