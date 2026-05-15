import type { ControlPlaneConfig } from "./config.js";
import { defaultControlPlaneConfig } from "./config.js";
import { controlPlanePlugins } from "./plugins/index.js";
import { controlPlaneRoutes } from "./routes/index.js";

export interface ControlPlaneServerPlan {
  readonly framework: "fastify";
  readonly host: string;
  readonly port: number;
  readonly pluginIds: readonly string[];
  readonly routeCount: number;
  readonly routePrefixes: readonly ["/beeloop/v1"];
  readonly implementationStatus: "contract_skeleton";
}

export function createControlPlaneServerPlan(config: ControlPlaneConfig = defaultControlPlaneConfig): ControlPlaneServerPlan {
  return {
    framework: config.framework,
    host: config.http.host,
    port: config.http.port,
    pluginIds: controlPlanePlugins.map((plugin) => plugin.id),
    routeCount: controlPlaneRoutes.length,
    routePrefixes: ["/beeloop/v1"],
    implementationStatus: config.implementationStatus
  };
}

export const controlPlaneServerPlan = createControlPlaneServerPlan();
