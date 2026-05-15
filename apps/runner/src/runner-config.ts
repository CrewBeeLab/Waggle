export interface RunnerConfig {
  readonly appName: "beeloop-runner";
  readonly version: "0.3.0";
  readonly deploymentArtifact: "sandbox_runner_image";
  readonly runtimeAdapter: "pi";
  readonly toolProxyBoundary: "beeloop_tool_proxy";
  readonly modelGatewayBoundary: "beeloop_model_gateway";
  readonly packageBundleMode: "read_only";
  readonly filesystemPersistence: "ephemeral_only";
  readonly implementationStatus: "contract_skeleton";
}

export const defaultRunnerConfig: RunnerConfig = {
  appName: "beeloop-runner",
  version: "0.3.0",
  deploymentArtifact: "sandbox_runner_image",
  runtimeAdapter: "pi",
  toolProxyBoundary: "beeloop_tool_proxy",
  modelGatewayBoundary: "beeloop_model_gateway",
  packageBundleMode: "read_only",
  filesystemPersistence: "ephemeral_only",
  implementationStatus: "contract_skeleton"
};
