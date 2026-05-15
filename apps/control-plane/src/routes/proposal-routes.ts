import type { ControlPlaneRoute } from "./route-contract.js";

export const proposalApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/proposals", ownerModule: "proposals", description: "List change proposals", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/proposals", ownerModule: "proposals", description: "Create change proposal", audience: "product_backend", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/proposals/:proposalId", ownerModule: "proposals", description: "Read change proposal", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/proposals/:proposalId/approve", ownerModule: "proposals", description: "Approve proposal", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/proposals/:proposalId/reject", ownerModule: "proposals", description: "Reject proposal", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/proposals/:proposalId/run-evals", ownerModule: "evals", description: "Run proposal evals", audience: "admin", implementationStatus: "contract_skeleton" }
];
