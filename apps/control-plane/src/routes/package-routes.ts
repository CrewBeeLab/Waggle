import type { ControlPlaneRoute } from "./route-contract.js";

export const packageApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/agent-packages", ownerModule: "registry", description: "List AgentPackages", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/agent-packages", ownerModule: "registry", description: "Register AgentPackage metadata", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/agent-packages/:packageId", ownerModule: "registry", description: "Read AgentPackage", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/agent-packages/:packageId/versions", ownerModule: "registry", description: "List AgentPackage versions", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/agent-packages/:packageId/versions", ownerModule: "registry", description: "Create AgentPackage version draft", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/agent-packages/:packageId/versions/:version/validate", ownerModule: "registry", description: "Validate AgentPackage version release evidence", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/agent-packages/:packageId/versions/:version/release", ownerModule: "release", description: "Release approved AgentPackage version", audience: "admin", implementationStatus: "contract_skeleton" },
  { method: "POST", path: "/beeloop/v1/agent-packages/:packageId/versions/:version/rollback", ownerModule: "release", description: "Rollback AgentPackage version", audience: "admin", implementationStatus: "contract_skeleton" }
];
