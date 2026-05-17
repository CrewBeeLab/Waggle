export interface ControlPlaneConfig {
  readonly appName: "beeloop-control-plane";
  readonly version: "0.4.0";
  readonly framework: "fastify";
  readonly schemaStack: readonly ["zod", "json_schema"];
  readonly http: {
    readonly host: "0.0.0.0";
    readonly port: 8080;
  };
  readonly contractFiles: {
    readonly securityPolicy: "config/security.policy.v0.4.json";
    readonly toolRegistry: "config/tool-registry.sample.v0.4.json";
    readonly packageRegistry: "config/package-registry.sample.v0.4.json";
    readonly productBoundary: "config/product-boundary.sample.v0.4.json";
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
  version: "0.4.0",
  framework: "fastify",
  schemaStack: ["zod", "json_schema"],
  http: {
    host: "0.0.0.0",
    port: 8080
  },
  contractFiles: {
    securityPolicy: "config/security.policy.v0.4.json",
    toolRegistry: "config/tool-registry.sample.v0.4.json",
    packageRegistry: "config/package-registry.sample.v0.4.json",
    productBoundary: "config/product-boundary.sample.v0.4.json"
  },
  runtime: {
    defaultAdapter: "pi",
    sandboxRunnerImage: "sandbox_runner_image",
    runnerApp: "apps/runner"
  },
  ordinaryUserHarnessUi: "not_exposed",
  implementationStatus: "contract_skeleton"
};
