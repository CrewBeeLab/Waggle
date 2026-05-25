import { runnerPayloadLoadPlan } from "./run-payload-loader.js";
import { defaultRunnerConfig } from "./runner-config.js";
import { runnerEventEmitterPlan } from "./runner-event-emitter.js";
import { runOncePlan } from "./run-once.js";
import { runPiCodingSdkPlan } from "./run-pi-coding-sdk.js";
import { runPiCorePlan } from "./run-pi-core.js";
import { runnerShutdownPlan } from "./shutdown.js";

export interface RunnerMainEntrypoint {
  readonly command: "beeloop-runner";
  readonly deploymentArtifact: "sandbox_runner_image";
  readonly runtimeAdapter: "pi";
  readonly payloadSource: typeof runnerPayloadLoadPlan.source;
  readonly eventChannel: typeof runnerEventEmitterPlan.channel;
  readonly runOnce: typeof runOncePlan.entrypoint;
  readonly productionAdapter: typeof runPiCorePlan.adapter;
  readonly debugAdapter: typeof runPiCodingSdkPlan.adapter;
  readonly shutdown: typeof runnerShutdownPlan.sandboxDeadline;
  readonly implementationStatus: "contract_skeleton";
}

export const runnerMainEntrypoint: RunnerMainEntrypoint = {
  command: "beeloop-runner",
  deploymentArtifact: defaultRunnerConfig.deploymentArtifact,
  runtimeAdapter: defaultRunnerConfig.runtimeAdapter,
  payloadSource: runnerPayloadLoadPlan.source,
  eventChannel: runnerEventEmitterPlan.channel,
  runOnce: runOncePlan.entrypoint,
  productionAdapter: runPiCorePlan.adapter,
  debugAdapter: runPiCodingSdkPlan.adapter,
  shutdown: runnerShutdownPlan.sandboxDeadline,
  implementationStatus: defaultRunnerConfig.implementationStatus
};

export const runnerMainStages = [
  "load prepared payload",
  "validate run-scoped RunPermissionBoundary",
  "read RunEnvelope from BEELOOP_RUN_ENVELOPE_PATH",
  "create production PiCoreAdapter plan",
  "reserve PiCodingSdkAdapter for local dev, debug, and playground use only",
  "emit events through RuntimeEventSink to Control Plane",
  "apply run, tool, model stream, idle, and sandbox activeDeadlineSeconds timeouts",
  "attach Tool Proxy and Model Gateway boundaries",
  "stream runner and PI events to Control Plane",
  "exit without sandbox persistence"
] as const;
