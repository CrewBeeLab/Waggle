import type { ControlPlaneRoute } from "./route-contract.js";

export const devApiRoutes: readonly ControlPlaneRoute[] = [
  { method: "GET", path: "/beeloop/v1/dev/runtime-adapters", ownerModule: "runtime", description: "Read runtime adapter contract metadata", audience: "developer_console", implementationStatus: "contract_skeleton" },
  { method: "GET", path: "/beeloop/v1/dev/schema-contracts", ownerModule: "schemas", description: "Read SDK schema contract metadata", audience: "developer_console", implementationStatus: "contract_skeleton" }
];
