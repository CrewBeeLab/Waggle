export interface RunnerBootstrapPlan {
  deploymentArtifact: "sandbox_runner_image";
  runtimeAdapter: "pi";
  builtInTools: "disabled";
  extensionDiscovery: "disabled";
  toolExecutionBoundary: "waggle_tool_proxy";
  modelBoundary: "waggle_model_gateway";
}

export const runnerBootstrapPlan: RunnerBootstrapPlan = {
  deploymentArtifact: "sandbox_runner_image",
  runtimeAdapter: "pi",
  builtInTools: "disabled",
  extensionDiscovery: "disabled",
  toolExecutionBoundary: "waggle_tool_proxy",
  modelBoundary: "waggle_model_gateway"
};

export const runnerResponsibilities = [
  "receive a prepared run context from Control Plane",
  "execute inside the per-run sandbox",
  "start the selected runtime adapter session",
  "route model access through Model Gateway",
  "route tool calls through Tool Proxy",
  "stream runtime events back to Control Plane",
  "exit without persisting long-term state in the sandbox"
] as const;

export * from "./main.js";
export * from "./control-plane-runner.js";
export * from "./emit-run-event.js";
export * from "./load-run-envelope.js";
export * from "./pi-session-runner.js";
export * from "./run-pi-coding-sdk.js";
export * from "./run-pi-core.js";
export * from "./run-once.js";
export * from "./run-payload-loader.js";
export * from "./runner-config.js";
export * from "./runner-services.js";
export * from "./runner-event-emitter.js";
export * from "./shutdown.js";
