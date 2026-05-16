export interface SandboxK8sJobSecurityPlan {
  readonly automountServiceAccountToken: false;
  readonly runAsNonRoot: true;
  readonly readOnlyRootFilesystem: true;
  readonly allowPrivilegeEscalation: false;
  readonly capabilitiesDrop: readonly ["ALL"];
  readonly seccompProfileType: "RuntimeDefault";
  readonly scratchVolume: "emptyDir";
  readonly hostPathVolumesAllowed: false;
  readonly rawSecretEnvAllowed: false;
}

export const sandboxK8sJobSecurityPlan: SandboxK8sJobSecurityPlan = {
  automountServiceAccountToken: false,
  runAsNonRoot: true,
  readOnlyRootFilesystem: true,
  allowPrivilegeEscalation: false,
  capabilitiesDrop: ["ALL"],
  seccompProfileType: "RuntimeDefault",
  scratchVolume: "emptyDir",
  hostPathVolumesAllowed: false,
  rawSecretEnvAllowed: false
};

export interface SandboxSpecBuilderPlan {
  readonly builder: "SandboxSpecBuilder";
  readonly output: "Kubernetes Job spec";
  readonly security: SandboxK8sJobSecurityPlan;
  readonly implementationStatus: "contract_skeleton";
}

export const sandboxSpecBuilderPlan: SandboxSpecBuilderPlan = {
  builder: "SandboxSpecBuilder",
  output: "Kubernetes Job spec",
  security: sandboxK8sJobSecurityPlan,
  implementationStatus: "contract_skeleton"
};
