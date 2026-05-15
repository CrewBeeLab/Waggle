export interface ControlPlaneConfig {
  readonly appName: "beeloop-control-plane";
  readonly version: "0.3.0";
  readonly framework: "fastify";
  readonly schemaStack: readonly ["zod", "json_schema"];
  readonly http: {
    readonly host: "0.0.0.0";
    readonly port: 8080;
  };
  readonly contractFiles: {
    readonly securityPolicy: "config/security.policy.v0.3.json";
    readonly toolRegistry: "config/tools.planbee.v0.3.json";
    readonly packageRegistry: "config/package-registry.local.json";
  };
  readonly runtime: {
    readonly defaultAdapter: "pi";
    readonly sandboxRunnerImage: "sandbox_runner_image";
    readonly runnerApp: "apps/runner";
  };
  readonly ordinaryUserHarnessUi: "not_exposed";
  readonly implementationStatus: "contract_skeleton";
}

export const defaultControlPlaneConfig: ControlPlaneConfig = {
  appName: "beeloop-control-plane",
  version: "0.3.0",
  framework: "fastify",
  schemaStack: ["zod", "json_schema"],
  http: {
    host: "0.0.0.0",
    port: 8080
  },
  contractFiles: {
    securityPolicy: "config/security.policy.v0.3.json",
    toolRegistry: "config/tools.planbee.v0.3.json",
    packageRegistry: "config/package-registry.local.json"
  },
  runtime: {
    defaultAdapter: "pi",
    sandboxRunnerImage: "sandbox_runner_image",
    runnerApp: "apps/runner"
  },
  ordinaryUserHarnessUi: "not_exposed",
  implementationStatus: "contract_skeleton"
};
