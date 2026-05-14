import { controlPlaneRoutes } from "./routes.js";

export interface ControlPlaneBootstrapPlan {
  framework: "fastify";
  schema: ["zod", "json_schema"];
  routes: number;
  defaultPermissionDecision: "deny";
  ordinaryUserUi: "not_exposed";
}

export const controlPlaneBootstrapPlan: ControlPlaneBootstrapPlan = {
  framework: "fastify",
  schema: ["zod", "json_schema"],
  routes: controlPlaneRoutes.length,
  defaultPermissionDecision: "deny",
  ordinaryUserUi: "not_exposed"
};

export { controlPlaneRoutes } from "./routes.js";
