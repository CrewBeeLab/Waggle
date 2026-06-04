import type { ControlPlaneConfig } from "./config.js";
import { defaultControlPlaneConfig } from "./config.js";
import fastify, { type FastifyInstance } from "fastify";
import { registerControlPlaneHttpRoutes } from "./http-routes.js";
import { controlPlanePlugins } from "./plugins/index.js";
import { controlPlaneRoutes } from "./routes/index.js";
import { createControlPlaneServices, type ControlPlaneServices } from "./services.js";

export interface ControlPlaneServerPlan {
  readonly framework: "fastify";
  readonly host: string;
  readonly port: number;
  readonly pluginIds: readonly string[];
  readonly routeCount: number;
  readonly routePrefixes: readonly ["/waggle/v1"];
  readonly implementationStatus: ControlPlaneConfig["implementationStatus"];
}

export function createControlPlaneServerPlan(config: ControlPlaneConfig = defaultControlPlaneConfig): ControlPlaneServerPlan {
  return {
    framework: config.framework,
    host: config.http.host,
    port: config.http.port,
    pluginIds: controlPlanePlugins.map((plugin) => plugin.id),
    routeCount: controlPlaneRoutes.length,
    routePrefixes: ["/waggle/v1"],
    implementationStatus: config.implementationStatus
  };
}

export const controlPlaneServerPlan = createControlPlaneServerPlan();

export interface CreateControlPlaneAppOptions {
  readonly config?: ControlPlaneConfig;
  readonly services?: ControlPlaneServices;
}

export interface ControlPlaneAppHandle {
  readonly app: FastifyInstance;
  readonly services: ControlPlaneServices;
}

export async function createControlPlaneApp(options: CreateControlPlaneAppOptions = {}): Promise<ControlPlaneAppHandle> {
  const config = options.config ?? defaultControlPlaneConfig;
  const services = options.services ?? await createControlPlaneServices(config);
  const app = fastify({ logger: false });

  app.addHook("onClose", async () => {
    await services.close();
  });

  registerControlPlaneHttpRoutes({ app, config, services });

  return { app, services };
}
