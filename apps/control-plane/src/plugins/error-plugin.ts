import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const errorPluginPlan: ControlPlanePluginPlan = {
  id: "error",
  purpose: "Reserve fail-closed error normalization for route handlers and product callbacks.",
  registers: ["safe error response seam", "callback failure handling seam"],
  guards: ["permission uncertainty denies", "trace persistence failure fails run", "model/tool errors are sanitized"],
  implementationStatus: "contract_skeleton"
};
