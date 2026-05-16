export const sandboxAllowedNetworkPolicyEgress = [
  "beeloop-control-plane",
  "beeloop-model-gateway",
  "product-internal-tool-endpoint"
] as const;

export const sandboxDeniedNetworkPolicyEgress = [
  "postgresql",
  "redis",
  "minio-admin",
  "kubernetes-api",
  "docker-socket",
  "arbitrary-public-internet",
  "host-lan",
  "metadata-endpoint"
] as const;

export interface NetworkPolicyBuilderPlan {
  readonly builder: "NetworkPolicyBuilder";
  readonly defaultEgress: "deny";
  readonly allowedEgress: typeof sandboxAllowedNetworkPolicyEgress;
  readonly deniedEgress: typeof sandboxDeniedNetworkPolicyEgress;
  readonly implementationStatus: "contract_skeleton";
}

export const networkPolicyBuilderPlan: NetworkPolicyBuilderPlan = {
  builder: "NetworkPolicyBuilder",
  defaultEgress: "deny",
  allowedEgress: sandboxAllowedNetworkPolicyEgress,
  deniedEgress: sandboxDeniedNetworkPolicyEgress,
  implementationStatus: "contract_skeleton"
};
