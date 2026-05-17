import { createPiSessionPlan, piSessionManagerPlan, type PiSessionPlan } from "@crewbeelab/beeloop-runtime-pi";
import type { RunnerPayload } from "./run-payload-loader.js";
import { defaultRunnerConfig } from "./runner-config.js";

export interface PiSessionRunnerPlan {
  readonly runtimeAdapter: "pi";
  readonly session: PiSessionPlan;
  readonly manager: typeof piSessionManagerPlan;
  readonly sandboxImage: "sandbox_runner_image";
  readonly toolBoundary: "beeloop_tool_proxy";
  readonly modelBoundary: "beeloop_model_gateway";
  readonly implementationStatus: "contract_skeleton";
}

export function createPiSessionRunnerPlan(payload: RunnerPayload): PiSessionRunnerPlan {
  const optionalCapabilityToken = payload.capabilityToken === undefined ? {} : { capabilityToken: payload.capabilityToken };
  return {
    runtimeAdapter: defaultRunnerConfig.runtimeAdapter,
    session: createPiSessionPlan({
      runId: payload.runId,
      runRequest: payload.runRequest,
      ...optionalCapabilityToken,
      packageBundle: payload.packageBundle
    }),
    manager: piSessionManagerPlan,
    sandboxImage: defaultRunnerConfig.deploymentArtifact,
    toolBoundary: defaultRunnerConfig.toolProxyBoundary,
    modelBoundary: defaultRunnerConfig.modelGatewayBoundary,
    implementationStatus: defaultRunnerConfig.implementationStatus
  };
}
