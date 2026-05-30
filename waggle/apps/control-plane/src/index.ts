import { defaultControlPlaneConfig } from "./config.js";
import { controlPlanePlugins } from "./plugins/index.js";
import { controlPlaneRoutes } from "./routes/index.js";

export interface ControlPlaneBootstrapPlan {
  framework: "fastify";
  schema: ["zod", "json_schema"];
  routes: number;
  plugins: number;
  defaultPermissionDecision: "deny";
  ordinaryUserUi: "not_exposed";
  implementationStatus: "contract_skeleton";
}

export const controlPlaneBootstrapPlan: ControlPlaneBootstrapPlan = {
  framework: "fastify",
  schema: ["zod", "json_schema"],
  routes: controlPlaneRoutes.length,
  plugins: controlPlanePlugins.length,
  defaultPermissionDecision: "deny",
  ordinaryUserUi: defaultControlPlaneConfig.ordinaryUserHarnessUi,
  implementationStatus: "contract_skeleton"
};

export * from "./config.js";
export * from "./main.js";
export * from "./plugins/index.js";
export * from "./routes/index.js";
export * from "./server.js";
