import { defaultControlPlaneConfig } from "./config.js";
import { createControlPlaneServerPlan } from "./server.js";

export interface ControlPlaneMainEntrypoint {
  readonly command: "beeloop-control-plane";
  readonly loadsConfig: "config/security.policy.v0.3.json";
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
