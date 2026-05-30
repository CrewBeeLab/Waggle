export interface RunnerConfig {
  readonly appName: "waggle-runner";
  readonly deploymentArtifact: "sandbox_runner_image";
  readonly runtimeAdapter: "pi";
  readonly toolProxyBoundary: "waggle_tool_proxy";
  readonly modelGatewayBoundary: "waggle_model_gateway";
  readonly packageBundleMode: "read_only";
  readonly filesystemPersistence: "ephemeral_only";
  readonly implementationStatus: "contract_skeleton";
}

export const defaultRunnerConfig: RunnerConfig = {
  appName: "waggle-runner",
  deploymentArtifact: "sandbox_runner_image",
  runtimeAdapter: "pi",
  toolProxyBoundary: "waggle_tool_proxy",
  modelGatewayBoundary: "waggle_model_gateway",
  packageBundleMode: "read_only",
  filesystemPersistence: "ephemeral_only",
  implementationStatus: "contract_skeleton"
};
