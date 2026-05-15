import { runnerPayloadLoadPlan } from "./run-payload-loader.js";
import { defaultRunnerConfig } from "./runner-config.js";
import { runnerEventEmitterPlan } from "./runner-event-emitter.js";

export interface RunnerMainEntrypoint {
  readonly command: "beeloop-runner";
  readonly deploymentArtifact: "sandbox_runner_image";
  readonly runtimeAdapter: "pi";
  readonly payloadSource: typeof runnerPayloadLoadPlan.source;
  readonly eventChannel: typeof runnerEventEmitterPlan.channel;
  readonly implementationStatus: "contract_skeleton";
}

export const runnerMainEntrypoint: RunnerMainEntrypoint = {
  command: "beeloop-runner",
  deploymentArtifact: defaultRunnerConfig.deploymentArtifact,
  runtimeAdapter: defaultRunnerConfig.runtimeAdapter,
  payloadSource: runnerPayloadLoadPlan.source,
  eventChannel: runnerEventEmitterPlan.channel,
  implementationStatus: defaultRunnerConfig.implementationStatus
};

export const runnerMainStages = [
  "load prepared payload",
  "validate run-scoped capability token",
  "create PI session plan",
  "attach Tool Proxy and Model Gateway boundaries",
  "stream runner and PI events to Control Plane",
  "exit without sandbox persistence"
] as const;
