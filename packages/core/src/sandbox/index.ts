export * from "./k8s-job-builder.js";
export * from "./network-policy-builder.js";

export const sandboxSecurityDefaults = {
  perRun: true,
  readOnlyRootFilesystem: true,
  allowPrivilegeEscalation: false,
  dropAllCapabilities: true,
  automountServiceAccountToken: false,
  arbitraryInternetEgress: false,
  databaseNetwork: false,
  redisNetwork: false,
  dockerSocket: false,
  kubernetesApiToken: false,
  destroyAfterRun: true
} as const;

export const sandboxAllowedEgress = ["beeloop-control-plane", "beeloop-model-gateway", "configured-product-tool-provider"] as const;
