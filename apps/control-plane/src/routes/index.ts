export type { ControlPlaneRoute, ControlPlaneRouteAudience, HttpMethod } from "./route-contract.js";
import { activeTaskApiRoutes } from "./active-task-routes.js";
import { devApiRoutes } from "./dev-routes.js";
import { attentionApiRoutes } from "./attention-routes.js";
import { healthApiRoutes } from "./health-routes.js";
import { memoryApiRoutes } from "./memory-routes.js";
import { modelApiRoutes } from "./model-routes.js";
import { packageApiRoutes } from "./package-routes.js";
import { proposalApiRoutes } from "./proposal-routes.js";
import { productIntegrationApiRoutes } from "./product-integration-routes.js";
import { projectApiRoutes } from "./project-routes.js";
import { releaseApiRoutes } from "./release-routes.js";
import { runApiRoutes } from "./run-routes.js";
import { sessionApiRoutes } from "./session-routes.js";
import { systemApiRoutes } from "./system-routes.js";
import { toolApiRoutes } from "./tool-routes.js";
import { traceApiRoutes } from "./trace-routes.js";
import { workerApiRoutes } from "./worker-routes.js";

export {
  activeTaskApiRoutes,
  attentionApiRoutes,
  devApiRoutes,
  healthApiRoutes,
  memoryApiRoutes,
  modelApiRoutes,
  packageApiRoutes,
  proposalApiRoutes,
  productIntegrationApiRoutes,
  projectApiRoutes,
  releaseApiRoutes,
  runApiRoutes,
  sessionApiRoutes,
  systemApiRoutes,
  toolApiRoutes,
  traceApiRoutes,
  workerApiRoutes
};

export const controlPlaneRoutes = [
  ...healthApiRoutes,
  ...activeTaskApiRoutes,
  ...attentionApiRoutes,
  ...modelApiRoutes,
  ...sessionApiRoutes,
  ...projectApiRoutes,
  ...runApiRoutes,
  ...packageApiRoutes,
  ...toolApiRoutes,
  ...productIntegrationApiRoutes,
  ...workerApiRoutes,
  ...memoryApiRoutes,
  ...traceApiRoutes,
  ...proposalApiRoutes,
  ...releaseApiRoutes,
  ...systemApiRoutes,
  ...devApiRoutes
] as const;
