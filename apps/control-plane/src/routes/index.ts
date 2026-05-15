export type { ControlPlaneRoute, ControlPlaneRouteAudience, HttpMethod } from "./route-contract.js";
export { memoryApiRoutes } from "./memory-routes.js";
export { packageApiRoutes } from "./package-routes.js";
export { proposalApiRoutes } from "./proposal-routes.js";
export { runApiRoutes } from "./run-routes.js";
export { toolApiRoutes } from "./tool-routes.js";

import { memoryApiRoutes } from "./memory-routes.js";
import { packageApiRoutes } from "./package-routes.js";
import { proposalApiRoutes } from "./proposal-routes.js";
import { runApiRoutes } from "./run-routes.js";
import { toolApiRoutes } from "./tool-routes.js";

export const controlPlaneRoutes = [
  ...runApiRoutes,
  ...packageApiRoutes,
  ...toolApiRoutes,
  ...memoryApiRoutes,
  ...proposalApiRoutes
] as const;
