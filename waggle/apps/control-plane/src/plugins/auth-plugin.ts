import type { ControlPlanePluginPlan } from "./plugin-contract.js";

export const authPluginPlan: ControlPlanePluginPlan = {
  id: "auth",
  purpose: "Reserve product backend, developer console, and admin authentication hooks before route handlers.",
  registers: ["product caller auth", "developer console auth", "admin auth"],
  guards: ["ordinary users do not access Harness internals", "external callers are authenticated before core logic"],
  implementationStatus: "contract_skeleton"
};
