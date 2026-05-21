import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const securityPolicyPluginPlan: ControlPlanePluginPlan = {
  id: "security_policy",
  purpose: "Load default-deny BeeLoop policy and expose policy decisions to route handlers.",
  registers: ["config/security.policy.v0.5.json", "CapabilityToken", "Permission Guard boundary"],
  guards: ["defaultDecision: deny", "capability token required", "protected tool families denied"],
  implementationStatus: "contract_skeleton"
};
