import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultControlPlaneConfig, loadControlPlaneConfigFromEnv } from "./config.js";
import { createControlPlaneApp, createControlPlaneServerPlan } from "./server.js";

export interface ControlPlaneMainEntrypoint {
  readonly command: "beeloop-control-plane";
  readonly loadsConfig: "config/security.policy.v0.5.json";
  readonly startsFramework: "fastify";
  readonly exposesOrdinaryUserUi: false;
  readonly implementationStatus: "contract_skeleton";
}

export const controlPlaneMainEntrypoint: ControlPlaneMainEntrypoint = {
  command: "beeloop-control-plane",
  loadsConfig: defaultControlPlaneConfig.contractFiles.securityPolicy,
  startsFramework: defaultControlPlaneConfig.framework,
  exposesOrdinaryUserUi: false,
  implementationStatus: "contract_skeleton"
};

export const controlPlaneMainPlan = createControlPlaneServerPlan(defaultControlPlaneConfig);

export async function startControlPlane(): Promise<void> {
  const config = loadControlPlaneConfigFromEnv();
  const { app } = await createControlPlaneApp({ config });
  await app.listen({ host: config.http.host, port: config.http.port });
}

function isDirectEntrypoint(metaUrl: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && fileURLToPath(metaUrl) === resolve(argv1);
}

if (isDirectEntrypoint(import.meta.url, process.argv[1])) {
  startControlPlane().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`BeeLoop Control Plane failed to start: ${message}`);
    process.exitCode = 1;
  });
}
