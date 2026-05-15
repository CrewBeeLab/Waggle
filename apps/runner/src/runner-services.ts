export interface RunnerServicesPlan {
  readonly toolExecutor: "RuntimeToolExecutor via BeeLoop Tool Proxy";
  readonly eventSink: "RuntimeEventSink to Control Plane";
  readonly packageLoader: "read_only_package_bundle";
  readonly modelGateway: "beeloop_model_gateway";
  readonly directPlanBeeApiAccess: false;
  readonly directDatabaseAccess: false;
  readonly implementationStatus: "contract_skeleton";
}

export const runnerServicesPlan: RunnerServicesPlan = {
  toolExecutor: "RuntimeToolExecutor via BeeLoop Tool Proxy",
  eventSink: "RuntimeEventSink to Control Plane",
  packageLoader: "read_only_package_bundle",
  modelGateway: "beeloop_model_gateway",
  directPlanBeeApiAccess: false,
  directDatabaseAccess: false,
  implementationStatus: "contract_skeleton"
};
