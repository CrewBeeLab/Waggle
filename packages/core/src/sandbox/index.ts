export * from "./k8s-job-builder.js";
export * from "./network-policy-builder.js";
import type { ExecutionEnvironmentType, RiskLevel, SandboxProfile } from "@crewbeelab/waggle-protocol";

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

export const sandboxAllowedEgress = ["waggle-control-plane", "waggle-model-gateway", "configured-product-tool-provider"] as const;

export interface ResolveSandboxProfileInput {
  readonly environmentType: ExecutionEnvironmentType;
  readonly riskLevel: RiskLevel;
  readonly profiles: readonly SandboxProfile[];
}

export interface SandboxProfileResolution {
  readonly profile?: SandboxProfile;
  readonly reason: "product_api_default" | "coding_workspace" | "high_risk_sandbox" | "eval_sandbox" | "no_matching_profile";
}

export function resolveSandboxProfile({ environmentType, riskLevel, profiles }: ResolveSandboxProfileInput): SandboxProfileResolution {
  if (environmentType === "product_api") {
    const profile = profiles.find((candidate) => candidate.backend === "none" && candidate.network === "product_only" && candidate.shell === "deny");
    return profile === undefined ? { reason: "no_matching_profile" } : { profile, reason: "product_api_default" };
  }
  if (environmentType === "project_workspace") {
    const profile = profiles.find((candidate) => candidate.backend === "git_worktree" && candidate.filesystem === "staged")
      ?? profiles.find((candidate) => candidate.backend === "process" && candidate.filesystem === "staged")
      ?? profiles.find((candidate) => candidate.scope === "workspace" || candidate.scope === "environment");
    return profile === undefined ? { reason: "no_matching_profile" } : { profile, reason: "coding_workspace" };
  }
  if (environmentType === "eval") {
    const profile = profiles.find((candidate) => candidate.scope === "run" && candidate.secrets !== "proxy_only");
    return profile === undefined ? { reason: "no_matching_profile" } : { profile, reason: "eval_sandbox" };
  }
  if (riskLevel === "high" || riskLevel === "critical" || riskLevel === "system") {
    const profile = profiles.find((candidate) => candidate.scope === "run" || candidate.scope === "session");
    return profile === undefined ? { reason: "no_matching_profile" } : { profile, reason: "high_risk_sandbox" };
  }
  return { reason: "no_matching_profile" };
}
