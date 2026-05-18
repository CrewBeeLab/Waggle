export type { ControlPlaneRoute, ControlPlaneRouteAudience, HttpMethod } from "./route-contract.js";
export { devApiRoutes } from "./dev-routes.js";
export { healthApiRoutes } from "./health-routes.js";
export { memoryApiRoutes } from "./memory-routes.js";
export { packageApiRoutes } from "./package-routes.js";
export { proposalApiRoutes } from "./proposal-routes.js";
export { productBoundaryApiRoutes } from "./product-boundary-routes.js";
export { productIntegrationApiRoutes } from "./product-integration-routes.js";
export { releaseApiRoutes } from "./release-routes.js";
export { runApiRoutes } from "./run-routes.js";
export { sessionApiRoutes } from "./session-routes.js";
export { systemApiRoutes } from "./system-routes.js";
export { toolApiRoutes } from "./tool-routes.js";
export { traceApiRoutes } from "./trace-routes.js";
export { workerApiRoutes } from "./worker-routes.js";

import { devApiRoutes } from "./dev-routes.js";
import { healthApiRoutes } from "./health-routes.js";
import { memoryApiRoutes } from "./memory-routes.js";
import { packageApiRoutes } from "./package-routes.js";
import { proposalApiRoutes } from "./proposal-routes.js";
import { productBoundaryApiRoutes } from "./product-boundary-routes.js";
import { productIntegrationApiRoutes } from "./product-integration-routes.js";
import { releaseApiRoutes } from "./release-routes.js";
import { runApiRoutes } from "./run-routes.js";
import { sessionApiRoutes } from "./session-routes.js";
import { systemApiRoutes } from "./system-routes.js";
import { toolApiRoutes } from "./tool-routes.js";
import { traceApiRoutes } from "./trace-routes.js";
import { workerApiRoutes } from "./worker-routes.js";

export const controlPlaneRoutes = [
  ...healthApiRoutes,
  ...sessionApiRoutes,
  ...runApiRoutes,
  ...packageApiRoutes,
  ...toolApiRoutes,
  ...productIntegrationApiRoutes,
  ...productBoundaryApiRoutes,
  ...workerApiRoutes,
  ...memoryApiRoutes,
  ...traceApiRoutes,
  ...proposalApiRoutes,
  ...releaseApiRoutes,
  ...systemApiRoutes,
  ...devApiRoutes
] as const;
