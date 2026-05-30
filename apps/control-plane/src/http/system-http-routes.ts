import type { FastifyInstance } from "fastify";
import type { ControlPlaneConfig } from "../config.js";
import type { ControlPlaneServices } from "../services.js";

interface RegisterSystemHttpRoutesInput {
  readonly app: FastifyInstance;
  readonly config: ControlPlaneConfig;
  readonly services: ControlPlaneServices;
}

export function registerSystemHttpRoutes({ app, config, services }: RegisterSystemHttpRoutesInput): void {
  app.get("/waggle/v1/health", async () => ({
    status: "ok",
    appName: config.appName,
    storage: await services.storageHealth(),
    ordinaryUserHarnessUi: config.ordinaryUserHarnessUi
  }));

  app.get("/waggle/v1/system/storage", async () => ({
    ...services.storageProfileInfo(),
    health: await services.storageHealth(),
    hidesSecrets: true
  }));
}
