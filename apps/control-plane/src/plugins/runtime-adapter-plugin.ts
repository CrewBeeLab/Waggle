import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const runtimeAdapterPluginPlan: ControlPlanePluginPlan = {
  id: "runtime_adapter_registry",
  purpose: "Bind Control Plane run orchestration to the PI runtime adapter package.",
  registers: ["runtimeAdapter: pi", "apps/runner sandbox boundary"],
  guards: ["PI built-in tools disabled", "extension discovery disabled", "Tool Proxy only"],
  implementationStatus: "contract_skeleton"
};
