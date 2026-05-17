export * from "./k8s-job-builder.js";
export * from "./network-policy-builder.js";

export const sandboxScopes = ["none", "tool", "run", "session", "workspace", "environment"] as const;

export const sandboxSecurityDefaults = {
  defaultScope: "run_or_session_for_high_risk_only",
  sandboxIsPolicyNotRunner: true,
  readOnlyRootFilesystem: true,
  allowPrivilegeEscalation: false,
  dropAllCapabilities: true,
  automountServiceAccountToken: false,
  arbitraryInternetEgress: false,
  databaseNetwork: false,
  redisNetwork: false,
  dockerSocket: false,
  kubernetesApiToken: false,
  destroyByLifecyclePolicy: true
} as const;

export const sandboxAllowedEgress = ["beeloop-control-plane", "beeloop-model-gateway", "configured-product-tool-provider"] as const;
