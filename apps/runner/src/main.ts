import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runControlPlaneRunner } from "./control-plane-runner.js";
import { runnerPayloadLoadPlan } from "./run-payload-loader.js";
import { defaultRunnerConfig } from "./runner-config.js";
import { runnerEventEmitterPlan } from "./runner-event-emitter.js";
import { runOncePlan } from "./run-once.js";
import { runPiCodingSdkPlan } from "./run-pi-coding-sdk.js";
import { runPiCorePlan } from "./run-pi-core.js";
import { runnerShutdownPlan } from "./shutdown.js";

export interface RunnerMainEntrypoint {
  readonly command: "waggle-runner";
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
  command: "waggle-runner",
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
  "poll Control Plane execute-next for repository-backed local RunnerWorker runs",
  "validate run-scoped RunPermissionBoundary",
  "read RunEnvelope from WAGGLE_RUN_ENVELOPE_PATH",
  "create production PiCoreAdapter plan",
  "reserve PiCodingSdkAdapter for local dev, debug, and playground use only",
  "emit events through RuntimeEventSink to Control Plane",
  "apply run, tool, model stream, idle, and sandbox activeDeadlineSeconds timeouts",
  "attach Tool Proxy and Model Gateway boundaries",
  "stream runner and PI events to Control Plane",
  "exit without sandbox persistence"
] as const;

export async function main(): Promise<void> {
  const result = await runControlPlaneRunner({
    onEvent: (event) => {
      console.log(JSON.stringify({ type: "runner.poll", ...event }));
    }
  });
  console.log(JSON.stringify({ type: "runner.completed", ...result }));
}

if (isDirectRun(import.meta.url)) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "unknown runner failure";
    console.error(JSON.stringify({ type: "runner.failed", message }));
    process.exitCode = 1;
  });
}

function isDirectRun(moduleUrl: string): boolean {
  return process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(moduleUrl);
}
